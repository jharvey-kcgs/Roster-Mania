import { useEffect } from 'react';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';

import { colors } from '@/theme/colors';
import { fontFiles, headerTitleStyle } from '@/theme/fonts';

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts(fontFiles);

  useEffect(() => {
    if (fontsLoaded || fontError) SplashScreen.hideAsync();
  }, [fontsLoaded, fontError]);

  if (!fontsLoaded && !fontError) return null;

  return (
    <>
      <StatusBar style="light" />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: colors.surface },
          headerTintColor: colors.text,
          headerTitleStyle,
          contentStyle: { backgroundColor: colors.bg },
        }}
      >
        <Stack.Screen name="index" options={{ headerShown: false, title: 'Home' }} />
        <Stack.Screen name="settings" options={{ title: 'Settings' }} />
        <Stack.Screen name="howto" options={{ title: 'How to Play' }} />
        <Stack.Screen name="about" options={{ title: 'About & FAQ' }} />
        <Stack.Screen name="continue" options={{ title: 'Continue Run' }} />
        <Stack.Screen name="play/map" options={{ title: 'Choose a Region' }} />
        <Stack.Screen name="play/roster" options={{ title: 'Draft Your Roster' }} />
        <Stack.Screen name="play/season" options={{ title: 'Season', headerBackVisible: false }} />
        <Stack.Screen name="play/worlds" options={{ title: 'Worlds', headerBackVisible: false }} />
        <Stack.Screen name="play/standings" options={{ title: 'Worlds Results' }} />
        <Stack.Screen name="play/bracket" options={{ title: 'Playoff Bracket' }} />
        <Stack.Screen name="play/specdraft" options={{ title: 'Champion Draft', headerBackVisible: false }} />
        <Stack.Screen name="play/draft" options={{ title: 'Champion Draft' }} />
        <Stack.Screen name="play/match" options={{ title: 'Match', headerBackVisible: false }} />
        <Stack.Screen name="play/series-recap" options={{ title: 'Series Recap', headerBackVisible: false }} />
      </Stack>
    </>
  );
}
