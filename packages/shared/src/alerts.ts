export enum ServerAlertSection {
  PLUGINS = 'plugins'
}

export type TServerAlerts = Partial<Record<ServerAlertSection, number>>;
