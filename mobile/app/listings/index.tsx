import { Redirect, useLocalSearchParams } from 'expo-router';

/** Public browse lives on the Search tab (Jakob's law: bottom-nav Search, like Zillow / PropertyGuru). */
export default function ListingsRedirect() {
  const { listingType, q, state } = useLocalSearchParams<{
    listingType?: string;
    q?: string;
    state?: string;
  }>();
  return (
    <Redirect
      href={{
        pathname: '/(tabs)/search',
        params: {
          ...(listingType ? { listingType } : {}),
          ...(q ? { q } : {}),
          ...(state ? { st: state } : {}),
        },
      }}
    />
  );
}
