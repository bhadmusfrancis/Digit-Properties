import { Redirect } from 'expo-router';

/** Expo CLI opens digitproperties://expo-development-client — send that to Explore. */
export default function ExpoDevelopmentClient() {
  return <Redirect href="/home" />;
}
