const { withAndroidStyles } = require('expo/config-plugins');

const withDarkTheme = (config) =>
  withAndroidStyles(config, (mod) => {
    const appTheme = mod.modResults.resources.style.find(
      ({ $ }) => $.name === 'AppTheme'
    );

    appTheme.$.parent = 'Theme.AppCompat.NoActionBar';

    return mod;
  });

module.exports = withDarkTheme;
