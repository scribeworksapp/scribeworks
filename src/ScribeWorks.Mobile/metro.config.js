// Expo's Metro config. It finds the pnpm workspace at src/ on its own.
const { getDefaultConfig } = require('expo/metro-config');

module.exports = getDefaultConfig(__dirname);
