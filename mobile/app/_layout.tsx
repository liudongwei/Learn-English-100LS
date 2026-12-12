import Stack from 'expo-router/stack';

export default function RootLayout() {
  // Player route (app/player/[movieId].tsx) is full-screen push; tabs live under (tabs).
  return <Stack screenOptions={{ headerShown: false }} />;
}
