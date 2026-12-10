const path = require('path');
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

// The web app uses React 18 in the same workspace. A package with no react
// peerDependency (e.g. @expo-google-fonts) can pick that copy up on EAS and
// crash at startup, so every `react` import resolves from this app.
const appOrigin = path.join(__dirname, 'package.json');
config.resolver.resolveRequest = (context, moduleName, platform) => {
  const isReact = moduleName === 'react' || moduleName.startsWith('react/');
  return context.resolveRequest(
    isReact ? { ...context, originModulePath: appOrigin } : context,
    moduleName,
    platform
  );
};

module.exports = config;
