import React, { useCallback, useMemo, useRef, useState } from "react";
import { SafeAreaView } from "react-native-safe-area-context";
import {
  View,
  Text,
  Pressable,
  TextInput,
  StyleSheet,
  LayoutChangeEvent,
  KeyboardAvoidingView,
  Platform,
  Alert,
  Vibration,
} from "react-native";
import { Canvas, Rect, Group, Path, Skia } from "@shopify/react-native-skia";

// =====================
// CONFIG PIXELES / LOOK
// =====================
const GRID = 14;

// Base (antes de escalar)
const BASE_SCREEN_W = 360;
const BASE_HOURGLASS_H = 560;

const BASE_PANEL = 220;
const BASE_GAP = 3;

const ROT = Math.PI / 4;
const DIAMOND_SCALE = 0.78;

// Colores
const BG = "#000000";
const CASE_FILL = "#B7B7B2";
const CASE_STROKE = "#8E8E89";

const PANEL_BG = "#0F0F0F";
const PIX_OFF = "#252525";
const PIX_ON = "#303030";
const SAND = "#F6C343";

// =====================
// UI / TIEMPO
// =====================
type Unit = "seg" | "min" | "h" | "d";

function unitToSeconds(unit: Unit) {
  switch (unit) {
    case "seg":
      return 1;
    case "min":
      return 60;
    case "h":
      return 60 * 60;
    case "d":
      return 60 * 60 * 24;
  }
}

function clamp(v: number, a: number, b: number) {
  return Math.max(a, Math.min(b, v));
}

function unitLabel(unit: Unit) {
  switch (unit) {
    case "seg":
      return "seg";
    case "min":
      return "min";
    case "h":
      return "h";
    case "d":
      return "d";
  }
}

function formatByUnit(totalSeconds: number, unit: Unit) {
  const denom = unitToSeconds(unit);
  const v = totalSeconds / denom;

  // seg: entero
  if (unit === "seg") return `${Math.max(0, Math.floor(v))} ${unitLabel(unit)}`;

  // min/h/d: 2 decimales (limpia ceros)
  const fixed = v.toFixed(2);
  const pretty = fixed.replace(/\.00$/, "").replace(/(\.\d)0$/, "$1");
  return `${pretty} ${unitLabel(unit)}`;
}

export default function Seconda() {
  // =====================
  // INPUTS (usuario)
  // =====================
  const [amountText, setAmountText] = useState("60");
  const [unit, setUnit] = useState<Unit>("seg");

  const totalSeconds = useMemo(() => {
    const n = Number(amountText.replace(",", "."));
    if (!Number.isFinite(n) || n <= 0) return 0;
    return Math.round(n * unitToSeconds(unit));
  }, [amountText, unit]);

  // =====================
  // TIMER STATE (UI)
  // =====================
  const [isRunning, setIsRunning] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);

  // =====================
  // FINISH ALERT + SILENCIO
  // =====================
  const [muted, setMuted] = useState(false);
  const alarmIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const stopAlarm = () => {
    if (alarmIntervalRef.current) {
      clearInterval(alarmIntervalRef.current);
      alarmIntervalRef.current = null;
    }
    Vibration.cancel();
  };

  const startAlarm = () => {
    stopAlarm();
    if (muted) return;

    // Vibración repetida hasta OK
    alarmIntervalRef.current = setInterval(() => {
      Vibration.vibrate(400);
    }, 900);
  };

  // =====================
  // TIMER STATE (refs)  ✅ evita closures rotas
  // =====================
  const rafRef = useRef<number | null>(null);

  const runningRef = useRef(false);
  const pausedRef = useRef(false);

  const startTsRef = useRef<number>(0);
  const pausedAccumMsRef = useRef<number>(0);
  const pauseStartRef = useRef<number>(0);

  const totalSecondsRef = useRef<number>(0);
  totalSecondsRef.current = totalSeconds;

  // Para evitar pixeles abajo antes de empezar
  const hasStartedRef = useRef(false);

  const stopRaf = () => {
    if (rafRef.current != null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  };

  const onFinished = useCallback(() => {
    // dispara “alarma” hasta OK (vibración si no está silenciado)
    startAlarm();

    Alert.alert("¡Listo!", "El tiempo terminó.", [
      {
        text: "OK",
        onPress: () => {
          stopAlarm();
        },
        style: "default",
      },
    ]);

    // ✅ Notificación real en background requiere librería:
    // - react-native-push-notification (o Notifee)
    // - en iOS: permisos y configuración nativa
  }, [muted]);

  const tick = useCallback(() => {
    if (!runningRef.current || pausedRef.current) return;

    const now = Date.now();
    const elapsedMs = now - startTsRef.current - pausedAccumMsRef.current;
    const eSec = Math.floor(elapsedMs / 1000);

    const total = totalSecondsRef.current;

    if (total > 0 && eSec >= total) {
      setElapsedSec(total);
      runningRef.current = false;
      pausedRef.current = false;
      setIsRunning(false);
      setIsPaused(false);
      stopRaf();

      onFinished();
      return;
    }

    setElapsedSec(eSec);
    rafRef.current = requestAnimationFrame(tick);
  }, [onFinished]);

  const onStart = () => {
    if (totalSecondsRef.current <= 0) return;

    // Arranque desde cero
    if (!runningRef.current) {
      stopAlarm(); // si quedó sonando de una corrida anterior
      hasStartedRef.current = true;

      setElapsedSec(0);
      pausedAccumMsRef.current = 0;

      startTsRef.current = Date.now();
      runningRef.current = true;
      pausedRef.current = false;

      setIsRunning(true);
      setIsPaused(false);

      stopRaf();
      rafRef.current = requestAnimationFrame(tick);
      return;
    }

    // Reanudar si estaba pausado
    if (pausedRef.current) {
      const now = Date.now();
      pausedAccumMsRef.current += now - pauseStartRef.current;

      pausedRef.current = false;
      setIsPaused(false);

      stopRaf();
      rafRef.current = requestAnimationFrame(tick);
    }
  };

  const onPause = () => {
    if (!runningRef.current) return;
    if (pausedRef.current) return;

    pausedRef.current = true;
    pauseStartRef.current = Date.now();
    setIsPaused(true);

    stopRaf();
  };

  const onReset = () => {
    stopRaf();
    stopAlarm();

    runningRef.current = false;
    pausedRef.current = false;

    startTsRef.current = 0;
    pausedAccumMsRef.current = 0;
    pauseStartRef.current = 0;

    hasStartedRef.current = false;

    setIsRunning(false);
    setIsPaused(false);
    setElapsedSec(0);
  };

  // =====================
  // PROGRESS (0..1)
  // =====================
  const progress = useMemo(() => {
    if (!hasStartedRef.current || totalSeconds <= 0) return 0;
    return clamp(elapsedSec / totalSeconds, 0, 1);
  }, [elapsedSec, totalSeconds]);

  const remainingSec = useMemo(() => {
    if (totalSeconds <= 0) return 0;
    return Math.max(0, totalSeconds - elapsedSec);
  }, [totalSeconds, elapsedSec]);

  // =====================
  // RESPONSIVE (espacio para reloj)
  // =====================
  const [hourglassBox, setHourglassBox] = useState({ w: 0, h: 0 });

  const onHourglassLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    setHourglassBox({ w: width, h: height });
  };

  const uiScale = useMemo(() => {
    if (hourglassBox.w <= 0 || hourglassBox.h <= 0) return 1;
    const s = Math.min(
      hourglassBox.w / BASE_SCREEN_W,
      hourglassBox.h / BASE_HOURGLASS_H
    );
    return clamp(s, 0.55, 1);
  }, [hourglassBox]);

  // =====================
  // GEOMETRIA ESCALADA
  // =====================
  const PANEL = BASE_PANEL * uiScale;
  const GAP = BASE_GAP * uiScale;

  const cell = (PANEL - (GRID + 1) * GAP) / GRID;
  const px = (x: number) => GAP + x * (cell + GAP);
  const py = (y: number) => GAP + y * (cell + GAP);
  const center = PANEL / 2;

  const screenW = BASE_SCREEN_W * uiScale;
  const screenH = BASE_HOURGLASS_H * uiScale;
  const cxCanvas = screenW / 2;

  const CASE_W = 250 * uiScale;
  const CASE_H = 510 * uiScale;
  const CASE_X = cxCanvas - CASE_W / 2;
  const CASE_Y = screenH / 2 - CASE_H / 2;

  const waistY = CASE_Y + CASE_H / 2;
  const waistInset = 110 * uiScale;
  const waistBand = 230 * uiScale;

  const R = 30 * uiScale;
  const STROKE_W = 4 * uiScale;

  // Ajuste: rombos más cerca de bordes
  const topCenterY = CASE_Y + CASE_H * 0.24;
  const botCenterY = CASE_Y + CASE_H * 0.76;

  // =====================
  // ARENA (bottom vacío antes de empezar)
  // =====================
  const { topSandSet, bottomSandSet } = useMemo(() => {
    const toScreen = (cx: number, cy: number) => {
      const cos = Math.cos(ROT);
      const sin = Math.sin(ROT);

      const dx = cx - center;
      const dy = cy - center;

      const rx = dx * cos - dy * sin;
      const ry = dx * sin + dy * cos;

      return {
        sx: center + rx * DIAMOND_SCALE,
        sy: center + ry * DIAMOND_SCALE,
      };
    };

    const cells: { x: number; y: number; sx: number; sy: number }[] = [];

    for (let y = 0; y < GRID; y++) {
      for (let x = 0; x < GRID; x++) {
        const cxCell = px(x) + cell / 2;
        const cyCell = py(y) + cell / 2;
        const { sx, sy } = toScreen(cxCell, cyCell);
        cells.push({ x, y, sx, sy });
      }
    }

    const ordered = [...cells].sort((a, b) =>
      a.sy !== b.sy ? b.sy - a.sy : a.sx - b.sx
    );
    const keys = ordered.map((c) => `${c.x},${c.y}`);

    // ✅ Si no ha empezado, abajo = 0, arriba = 100%
    const p = hasStartedRef.current ? progress : 0;

    const topLevel = 1 - p;
    const botLevel = p;

    const topCount = Math.round(keys.length * topLevel);
    const botCount = Math.round(keys.length * botLevel);

    const top = new Set<string>();
    for (let i = 0; i < topCount; i++) top.add(keys[i]);

    const bot = new Set<string>();
    for (let i = 0; i < botCount; i++) bot.add(keys[i]);

    return { topSandSet: top, bottomSandSet: bot };
  }, [PANEL, GAP, cell, center, progress, uiScale]);

  // =====================
  // CARCASA PATH
  // =====================
  const casePath = useMemo(() => {
    const left = CASE_X;
    const right = CASE_X + CASE_W;
    const top = CASE_Y;
    const bottom = CASE_Y + CASE_H;

    const midTop = waistY - waistBand / 2;
    const midBot = waistY + waistBand / 2;

    const leftIn = left + waistInset;
    const rightIn = right - waistInset;

    const p = Skia.Path.Make();

    p.moveTo(left + R, top);

    p.lineTo(right - R, top);
    p.quadTo(right, top, right, top + R);

    p.lineTo(right, midTop);
    p.lineTo(rightIn, waistY);
    p.lineTo(right, midBot);

    p.lineTo(right, bottom - R);
    p.quadTo(right, bottom, right - R, bottom);

    p.lineTo(left + R, bottom);
    p.quadTo(left, bottom, left, bottom - R);

    p.lineTo(left, midBot);
    p.lineTo(leftIn, waistY);
    p.lineTo(left, midTop);

    p.lineTo(left, top + R);
    p.quadTo(left, top, left + R, top);

    p.close();
    return p;
  }, [CASE_X, CASE_Y, CASE_W, CASE_H, waistY, waistInset, waistBand, R]);

  // =====================
  // ROMBO (display)
  // =====================
  const renderDiamond = (sandSet: Set<string>, keyPrefix: string) => {
    const baseColorFor = (i: number) => (i % 7 === 0 ? PIX_ON : PIX_OFF);

    return (
      <Group
        origin={{ x: center, y: center }}
        transform={[{ rotate: ROT }, { scale: DIAMOND_SCALE }]}
      >
        <Rect x={0} y={0} width={PANEL} height={PANEL} color={PANEL_BG} />

        {Array.from({ length: GRID * GRID }).map((_, i) => {
          const x = i % GRID;
          const y = Math.floor(i / GRID);
          const k = `${x},${y}`;
          const color = sandSet.has(k) ? SAND : baseColorFor(i);

          return (
            <Rect
              key={`${keyPrefix}-${i}`}
              x={px(x)}
              y={py(y)}
              width={cell}
              height={cell}
              color={color}
            />
          );
        })}
      </Group>
    );
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: BG }} edges={["top", "bottom"]}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <View style={styles.container}>
          {/* ===== CARD CONTROLES ===== */}
          <View style={styles.card}>
            <View style={styles.headerRow}>
              <Text style={styles.title}>Reloj de arena</Text>

              <Pressable
                onPress={() => {
                  const next = !muted;
                  setMuted(next);
                  if (next) stopAlarm();
                }}
                style={[styles.muteBtn, muted && styles.muteBtnActive]}
              >
                <Text style={[styles.muteText, muted && styles.muteTextActive]}>
                  {muted ? "Silenciado" : "Silenciar"}
                </Text>
              </Pressable>
            </View>

            <View style={styles.row}>
              <View style={{ flex: 1 }}>
                <Text style={styles.label}>Tiempo</Text>
                <TextInput
                  value={amountText}
                  onChangeText={setAmountText}
                  keyboardType="numeric"
                  placeholder="60"
                  placeholderTextColor="#777"
                  style={styles.input}
                />
              </View>

              <View style={{ width: 12 }} />

              <View style={{ width: 190 }}>
                <Text style={styles.label}>Unidad</Text>
                <View style={styles.segment}>
                  {(
                    [
                      { v: "seg", label: "seg" },
                      { v: "min", label: "min" },
                      { v: "h", label: "h" },
                      { v: "d", label: "d" },
                    ] as { v: Unit; label: string }[]
                  ).map((opt) => {
                    const active = opt.v === unit;
                    return (
                      <Pressable
                        key={opt.v}
                        onPress={() => setUnit(opt.v)}
                        style={[styles.segBtn, active && styles.segBtnActive]}
                      >
                        <Text
                          style={[
                            styles.segText,
                            active && styles.segTextActive,
                          ]}
                        >
                          {opt.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            </View>

            <View style={[styles.row, { marginTop: 12 }]}>
              <Pressable
                onPress={onStart}
                style={[
                  styles.bigBtn,
                  styles.primaryBtn,
                  totalSeconds <= 0 && styles.btnDisabled,
                ]}
                disabled={totalSeconds <= 0}
              >
                <Text style={styles.primaryText}>
                  {runningRef.current && pausedRef.current ? "Reanudar" : "Empezar"}
                </Text>
              </Pressable>

              <View style={{ width: 10 }} />

              <Pressable
                onPress={onPause}
                style={[
                  styles.bigBtn,
                  styles.secondaryBtn,
                  (!isRunning || isPaused) && styles.btnDisabled,
                ]}
                disabled={!isRunning || isPaused}
              >
                <Text style={styles.secondaryText}>Pausar</Text>
              </Pressable>

              <View style={{ width: 10 }} />

              <Pressable onPress={onReset} style={[styles.bigBtn, styles.ghostBtn]}>
                <Text style={styles.ghostText}>Reiniciar</Text>
              </Pressable>
            </View>

            <View style={[styles.row, { marginTop: 14 }]}>
              <View style={styles.metric}>
                <Text style={styles.metricLabel}>Transcurrido</Text>
                <Text style={styles.metricValue}>
                  {formatByUnit(elapsedSec, unit)}
                </Text>
              </View>

              <View style={{ width: 12 }} />

              <View style={styles.metric}>
                <Text style={styles.metricLabel}>Restante</Text>
                <Text style={styles.metricValue}>
                  {formatByUnit(remainingSec, unit)}
                </Text>
              </View>
            </View>

            <View style={{ marginTop: 10 }}>
              <View style={styles.progressTrack}>
                <View style={[styles.progressFill, { width: `${progress * 100}%` }]} />
              </View>
              <Text style={styles.smallText}>
                Total: {formatByUnit(totalSeconds, unit)} • {Math.round(progress * 100)}%
              </Text>
            </View>
          </View>

          {/* ===== HOURGLASS SLOT ===== */}
          <View style={styles.hourglassSlot} onLayout={onHourglassLayout}>
            <Canvas style={{ width: screenW, height: screenH }}>
              <Path path={casePath} color={CASE_FILL} />
              <Path
                path={casePath}
                color={CASE_STROKE}
                style="stroke"
                strokeWidth={STROKE_W}
              />

              <Group
                transform={[
                  { translateX: cxCanvas - center },
                  { translateY: topCenterY - center },
                ]}
              >
                {renderDiamond(topSandSet, "top")}
              </Group>

              <Group
                transform={[
                  { translateX: cxCanvas - center },
                  { translateY: botCenterY - center },
                ]}
              >
                {renderDiamond(bottomSandSet, "bot")}
              </Group>
            </Canvas>
          </View>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    paddingHorizontal: 16,
    paddingTop: 10,
  },
  card: {
    backgroundColor: "rgba(255,255,255,0.06)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.08)",
    borderRadius: 18,
    padding: 16,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 10,
  },
  title: {
    color: "white",
    fontSize: 22,
    fontWeight: "700",
  },
  muteBtn: {
    height: 34,
    paddingHorizontal: 12,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.06)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.10)",
  },
  muteBtnActive: {
    backgroundColor: "rgba(246,195,67,0.14)",
    borderColor: "rgba(246,195,67,0.35)",
  },
  muteText: {
    color: "rgba(255,255,255,0.8)",
    fontWeight: "800",
    fontSize: 12,
  },
  muteTextActive: {
    color: "#F6C343",
  },

  label: {
    color: "rgba(255,255,255,0.7)",
    fontSize: 12,
    marginBottom: 6,
  },
  row: { flexDirection: "row", alignItems: "center" },
  input: {
    height: 44,
    borderRadius: 12,
    paddingHorizontal: 14,
    backgroundColor: "rgba(255,255,255,0.06)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.08)",
    color: "white",
    fontSize: 16,
  },
  segment: {
    height: 44,
    borderRadius: 12,
    overflow: "hidden",
    flexDirection: "row",
    backgroundColor: "rgba(255,255,255,0.06)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.08)",
  },
  segBtn: { flex: 1, alignItems: "center", justifyContent: "center" },
  segBtnActive: { backgroundColor: "rgba(255,255,255,0.14)" },
  segText: { color: "rgba(255,255,255,0.75)", fontWeight: "700", fontSize: 12 },
  segTextActive: { color: "white" },

  bigBtn: {
    flex: 1,
    height: 44,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  primaryBtn: { backgroundColor: "#F6C343" },
  primaryText: { color: "#111", fontWeight: "800", fontSize: 16 },

  secondaryBtn: {
    backgroundColor: "rgba(255,255,255,0.06)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.10)",
  },
  secondaryText: { color: "white", fontWeight: "700", fontSize: 16 },

  ghostBtn: {
    backgroundColor: "transparent",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.12)",
  },
  ghostText: { color: "rgba(255,255,255,0.85)", fontWeight: "700", fontSize: 16 },

  btnDisabled: { opacity: 0.35 },

  metric: {
    flex: 1,
    padding: 12,
    borderRadius: 14,
    backgroundColor: "rgba(255,255,255,0.05)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.08)",
  },
  metricLabel: { color: "rgba(255,255,255,0.6)", fontSize: 12 },
  metricValue: { color: "white", fontSize: 18, fontWeight: "800", marginTop: 4 },

  progressTrack: {
    height: 10,
    borderRadius: 999,
    backgroundColor: "rgba(255,255,255,0.08)",
    overflow: "hidden",
  },
  progressFill: {
    height: "100%",
    borderRadius: 999,
    backgroundColor: "#F6C343",
  },
  smallText: {
    color: "rgba(255,255,255,0.55)",
    marginTop: 8,
    fontSize: 12,
  },
  hourglassSlot: {
    flex: 1,
    marginTop: 14,
    alignItems: "center",
    justifyContent: "center",
  },
});
