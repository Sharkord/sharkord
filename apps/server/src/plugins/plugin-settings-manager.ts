import type { PluginSettings } from '@sharkord/plugin-sdk';
import {
  getSettingValueError,
  isPublicSetting,
  isReferenceSetting,
  isSecretSetting,
  type TPluginSettingDefinition,
  type TPluginSettingsResponse
} from '@sharkord/shared';
import { eq } from 'drizzle-orm';
import { db } from '../db';
import { countServerChannels } from '../db/queries/channels';
import { countRoles } from '../db/queries/roles';
import { pluginData } from '../db/schema';
import { invariant } from '../utils/invariant';
import { eventBus } from './event-bus';
import type { PluginLogger } from './plugin-logger';
import type { PluginStateStore } from './plugin-state-store';

class PluginSettingsManager {
  private settingDefinitions = new Map<string, TPluginSettingDefinition[]>();
  private settingValues = new Map<string, Record<string, unknown>>();

  constructor(
    private readonly pluginLogger: PluginLogger,
    private readonly stateStore: PluginStateStore,
    private readonly onPublicChange: () => void
  ) {}

  private loadFromDb = async (
    pluginId: string
  ): Promise<Record<string, unknown>> => {
    const row = await db
      .select({ settings: pluginData.settings })
      .from(pluginData)
      .where(eq(pluginData.pluginId, pluginId))
      .limit(1)
      .get();

    return row?.settings ?? {};
  };

  private saveToDb = async (
    pluginId: string,
    values: Record<string, unknown>
  ) => {
    await db
      .insert(pluginData)
      .values({
        pluginId,
        enabled: this.stateStore.isEnabled(pluginId),
        settings: values
      })
      .onConflictDoUpdate({
        target: pluginData.pluginId,
        set: { settings: values }
      });
  };

  private mergeWithDefaults = (
    definitions: readonly TPluginSettingDefinition[],
    dbValues: Record<string, unknown>
  ): Record<string, unknown> => {
    const merged: Record<string, unknown> = {};

    for (const definition of definitions) {
      merged[definition.key] =
        dbValues[definition.key] !== undefined
          ? dbValues[definition.key]
          : definition.defaultValue;
    }

    return merged;
  };

  // `0` is the unset default and points at nothing
  private assertReferencesExist = async (
    definition: TPluginSettingDefinition,
    value: number | number[]
  ) => {
    const ids = [...new Set([value].flat())].filter((id) => id !== 0);

    if (ids.length === 0) return;

    if (definition.type === 'channel') {
      const found = await countServerChannels(ids);

      invariant(found === ids.length, {
        code: 'NOT_FOUND',
        message: 'Channel not found.'
      });

      return;
    }

    const found = await countRoles(ids);

    invariant(found === ids.length, {
      code: 'NOT_FOUND',
      message: 'Role not found.'
    });
  };

  private setValue = async (pluginId: string, key: string, value: unknown) => {
    const values = { ...this.settingValues.get(pluginId), [key]: value };

    this.settingValues.set(pluginId, values);

    await this.saveToDb(pluginId, values);

    eventBus.emitTo(pluginId, 'setting:set', { key, value });

    const definitions = this.settingDefinitions.get(pluginId) ?? [];
    const definition = definitions.find((d) => d.key === key);

    if (definition && isPublicSetting(definition)) {
      this.onPublicChange();
    }
  };

  public register = async (
    pluginId: string,
    definitions: readonly TPluginSettingDefinition[]
  ): Promise<PluginSettings> => {
    this.settingDefinitions.set(pluginId, [...definitions]);

    const merged = this.mergeWithDefaults(
      definitions,
      await this.loadFromDb(pluginId)
    );

    this.settingValues.set(pluginId, merged);

    // persisted back so a newly added default exists in the database too
    await this.saveToDb(pluginId, merged);

    for (const definition of definitions) {
      if (definition.public && isSecretSetting(definition)) {
        this.pluginLogger.log(
          pluginId,
          'error',
          `Setting '${definition.key}' is a secret and is never sent to clients, \`public\` is ignored.`
        );
      }
    }

    if (definitions.some(isPublicSetting)) {
      this.onPublicChange();
    }

    this.pluginLogger.log(
      pluginId,
      'debug',
      `Registered ${definitions.length} setting(s): ${definitions.map((d) => d.key).join(', ')}`
    );

    return {
      get: (key: string) => this.settingValues.get(pluginId)?.[key],
      set: (key: string, value: unknown) => {
        const definition = this.settingDefinitions
          .get(pluginId)
          ?.find((d) => d.key === key);

        if (!definition) {
          this.pluginLogger.log(
            pluginId,
            'error',
            `Setting key '${key}' is not registered.`
          );

          return;
        }

        const valueError = getSettingValueError(definition, value);

        if (valueError) {
          this.pluginLogger.log(pluginId, 'error', valueError);

          return;
        }

        this.setValue(pluginId, key, value).catch((error) => {
          this.pluginLogger.log(
            pluginId,
            'error',
            `Failed to persist setting '${key}':`,
            error
          );
        });
      }
    };
  };

  public getSettings = async (
    pluginId: string
  ): Promise<TPluginSettingsResponse> => {
    const definitions = this.settingDefinitions.get(pluginId) ?? [];

    const values =
      this.settingValues.get(pluginId) ??
      this.mergeWithDefaults(definitions, await this.loadFromDb(pluginId));

    return {
      definitions,
      ...this.withoutSecrets(definitions, values)
    };
  };

  private withoutSecrets = (
    definitions: TPluginSettingDefinition[],
    values: Record<string, unknown>
  ) => {
    const visible: Record<string, unknown> = { ...values };
    const secretsSet: string[] = [];

    for (const definition of definitions) {
      if (!isSecretSetting(definition)) continue;

      if (String(visible[definition.key] ?? '').length > 0) {
        secretsSet.push(definition.key);
      }

      delete visible[definition.key];
    }

    return { values: visible, secretsSet };
  };

  public updateSetting = async (
    pluginId: string,
    key: string,
    value: unknown
  ) => {
    const definitions = this.settingDefinitions.get(pluginId);

    if (!definitions) {
      throw new Error(`Plugin '${pluginId}' has no registered settings.`);
    }

    const definition = definitions.find((d) => d.key === key);

    if (!definition) {
      throw new Error(
        `Setting '${key}' is not registered for plugin '${pluginId}'.`
      );
    }

    const valueError = getSettingValueError(definition, value);

    if (valueError) {
      throw new Error(valueError);
    }

    if (isReferenceSetting(definition)) {
      await this.assertReferencesExist(definition, value as number | number[]);
    }

    await this.setValue(pluginId, key, value);

    this.pluginLogger.log(
      pluginId,
      'debug',
      `Setting '${key}' updated to:`,
      isSecretSetting(definition) ? '****' : value
    );
  };

  public getPublicValues = (pluginId: string): Record<string, unknown> => {
    const definitions = this.settingDefinitions.get(pluginId) ?? [];
    const values = this.settingValues.get(pluginId) ?? {};
    const visible: Record<string, unknown> = {};

    for (const definition of definitions) {
      if (!isPublicSetting(definition)) continue;

      visible[definition.key] = values[definition.key];
    }

    return visible;
  };

  public unload = (pluginId: string) => {
    this.settingDefinitions.delete(pluginId);
    this.settingValues.delete(pluginId);
  };
}

export { PluginSettingsManager };
