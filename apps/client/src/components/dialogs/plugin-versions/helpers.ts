import semver from 'semver';

export const getDowngrade = (installed: string | undefined, target: string) => {
  if (!installed) return;

  const current = semver.parse(installed) ?? semver.coerce(installed);
  const next = semver.parse(target) ?? semver.coerce(target);

  if (!current || !next || !semver.lt(next, current)) return;

  return next.major < current.major ? 'major' : 'minor';
};
