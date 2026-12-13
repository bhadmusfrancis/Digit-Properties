import { Redirect, useLocalSearchParams } from 'expo-router';

export default function HomeListingsRedirect() {
  const { listingType, q } = useLocalSearchParams<{ listingType?: string; q?: string }>();
  return (
    <Redirect
      href={{
        pathname: '/(tabs)/search',
        params: {
          ...(listingType ? { listingType } : {}),
          ...(q ? { q } : {}),
        },
      }}
    />
  );
}
