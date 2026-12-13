/**
 * Injects Google Maps API key, social login IDs, and Google Sign-In native plugin from .env.
 * Expo loads EXPO_PUBLIC_* from `.env` before evaluating this file.
 */
module.exports = ({ config }) => {
  const mapsKey = process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY || '';
  const googleWebClientId = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID || '';
  const facebookAppId = process.env.EXPO_PUBLIC_FACEBOOK_APP_ID || '';

  const plugins = (config.plugins || []).map((plugin) => {
    if (plugin === 'react-native-maps' || (Array.isArray(plugin) && plugin[0] === 'react-native-maps')) {
      return ['react-native-maps', { androidGoogleMapsApiKey: mapsKey }];
    }
    return plugin;
  });

  const hasGoogleSignIn = plugins.some(
    (p) =>
      p === '@react-native-google-signin/google-signin' ||
      (Array.isArray(p) && p[0] === '@react-native-google-signin/google-signin')
  );
  if (!hasGoogleSignIn) {
    plugins.push('@react-native-google-signin/google-signin');
  }

  const hasExpoVideo = plugins.some(
    (p) => p === 'expo-video' || (Array.isArray(p) && p[0] === 'expo-video')
  );
  if (!hasExpoVideo) {
    plugins.push('expo-video');
  }

  return {
    ...config,
    android: {
      ...config.android,
      edgeToEdgeEnabled: true,
      config: {
        ...(config.android && config.android.config ? config.android.config : {}),
        googleMaps: {
          apiKey: mapsKey,
        },
      },
    },
    androidStatusBar: {
      ...(config.androidStatusBar || {}),
      backgroundColor: '#00000000',
      barStyle: 'dark-content',
      translucent: true,
    },
    androidNavigationBar: {
      ...(config.androidNavigationBar || {}),
      backgroundColor: '#00000000',
      barStyle: 'dark-content',
    },
    extra: {
      ...(config.extra || {}),
      googleWebClientId,
      facebookAppId,
    },
    plugins,
  };
};
