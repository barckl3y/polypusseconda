import React, { useEffect, useState } from "react";
import { SafeAreaView, View, Text, StyleSheet, StatusBar } from "react-native";
import Seconda from "./seconda";

function SplashScreen({ onFinish }: { onFinish: () => void }) {
  useEffect(() => {
    const t = setTimeout(onFinish, 3000);
    return () => clearTimeout(t);
  }, [onFinish]);

  return (
    <SafeAreaView style={styles.splash}>
      <StatusBar barStyle="light-content" />
      <View style={styles.splashCenter}>
        <Text style={styles.brand}>seconda</Text>
        <Text style={styles.byline}>Developed by Webuggers</Text>
      </View>
    </SafeAreaView>
  );
}

export default function App() {
  const [ready, setReady] = useState(false);

  return ready ? <Seconda /> : <SplashScreen onFinish={() => setReady(true)} />;
}

const styles = StyleSheet.create({
  splash: {
    flex: 1,
    backgroundColor: "#000",
  },
  splashCenter: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  brand: {
    color: "#F6C343",
    fontSize: 54,
    fontWeight: "900",
    letterSpacing: 0.5,
  },
  byline: {
    marginTop: 10,
    color: "rgba(255,255,255,0.75)",
    fontSize: 16,
    fontWeight: "500",
  },
});
