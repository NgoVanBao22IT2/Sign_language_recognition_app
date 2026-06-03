import React, { useState, useEffect, useRef } from 'react';
import {
    View,
    Text,
    StyleSheet,
    TouchableOpacity,
    Dimensions,
    ActivityIndicator,
    SafeAreaView,
    StatusBar
} from 'react-native';
import { WebView } from 'react-native-webview';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import * as Speech from 'expo-speech';
import { API_BASE } from '../constants/Config';
import { FEEDBACK_DICT, getFriendlyName } from '../constants/FeedbackDictionary';
import { useIsFocused } from '@react-navigation/native';

const { width } = Dimensions.get('window');

export default function PracticeCameraScreen({ navigation, route }) {
    const { lessonId, lessonTitle } = route.params || { lessonId: 1, lessonTitle: "ME" };
    const isFocused = useIsFocused();
    const webViewRef = useRef(null);
    
    const [prediction, setPrediction] = useState('Wait...');
    const [confidence, setConfidence] = useState(0);
    const [feedbackMessage, setFeedbackMessage] = useState('');
    const [wsConnected, setWsConnected] = useState(false);
    const [reps, setReps] = useState(0);
    const [isLocked, setIsLocked] = useState(false);
    const [lockCountdown, setLockCountdown] = useState(0);
    const [isSaving, setIsSaving] = useState(false);
    const [isCompleted, setIsCompleted] = useState(false);
    const [msgCount, setMsgCount] = useState(0);
    
    const ws = useRef(null);
    const countdownTimer = useRef(null);
    const hasNewPrediction = useRef(false);
    const isLockedRef = useRef(false);
    const lastSpeechTimeRef = useRef(0);
    const feedbackTimerRef = useRef(null);
    const consecutiveWrongCount = useRef(0);
    const lastWrongWord = useRef("");

    useEffect(() => {
        isLockedRef.current = isLocked;
    }, [isLocked]);

    // Stop speech on navigation blur & unmount
    useEffect(() => {
        const unsubscribe = navigation.addListener('blur', () => {
            Speech.stop();
        });
        return () => {
            unsubscribe();
            Speech.stop();
        };
    }, [navigation]);

    useEffect(() => {
        if (isFocused) {
            webViewRef.current?.injectJavaScript('if (window.startCamera) window.startCamera(); true;');
        } else {
            webViewRef.current?.injectJavaScript('if (window.stopCamera) window.stopCamera(); true;');
        }
    }, [isFocused]);

    // Normalize words for matching
    const normalizeWord = (text) => {
        if (!text) return "";
        let clean = text.toUpperCase().trim().replace(/[\s\-_]/g, "");
        if (clean === "EAT") return "EAT1";
        if (clean === "DRINK") return "DRINK1";
        if (clean === "WANT") return "WANT1";
        if (clean === "WHAT") return "WHAT1";
        return clean;
    };

    const targetWordNormalized = normalizeWord(lessonTitle);

    // Connect to WebSocket
    useEffect(() => {
        let active = true;
        const connectWS = async () => {
            try {
                const token = await AsyncStorage.getItem('userToken');
                const tokenParam = token ? `?token=${token}` : '';
                const wsUrl = API_BASE.replace('http', 'ws') + `/api/v1/recognition/ws${tokenParam}`;
                
                ws.current = new WebSocket(wsUrl);
                
                ws.current.onopen = () => {
                    if (active) setWsConnected(true);
                };
                
                ws.current.onmessage = (e) => {
                    if (!active) return;
                    try {
                        const data = JSON.parse(e.data);
                        if (data.prediction !== undefined) {
                            setPrediction(data.prediction);
                        }
                        if (data.confidence !== undefined) {
                            setConfidence(data.confidence);
                        }
                        if (!isLockedRef.current) {
                            hasNewPrediction.current = true;
                        }
                        setMsgCount(prev => prev + 1);
                    } catch (err) {
                        console.log("Error parsing WS message:", err);
                    }
                };
                
                ws.current.onclose = () => {
                    if (active) {
                        setWsConnected(false);
                        // Retry connection
                        setTimeout(connectWS, 3000);
                    }
                };
            } catch (err) {
                console.log("WS Setup Error:", err);
            }
        };

        connectWS();

        return () => {
            active = false;
            ws.current?.close();
            if (countdownTimer.current) clearInterval(countdownTimer.current);
        };
    }, []);

    // Check prediction match
    useEffect(() => {
        if (isLocked || isCompleted || !hasNewPrediction.current) return;
        
        const predictedNorm = normalizeWord(prediction);
        if (predictedNorm === targetWordNormalized && confidence >= 0.70) {
            // Success detection!
            const newReps = reps + 1;
            setReps(newReps);
            hasNewPrediction.current = false; // Reset to require a new prediction after unlock
            
            // Reset wrong counters on success
            consecutiveWrongCount.current = 0;
            lastWrongWord.current = "";
            
            // Clear any active feedback timer
            if (feedbackTimerRef.current) {
                clearTimeout(feedbackTimerRef.current);
            }
            setFeedbackMessage(""); // Clear feedback on correct sign
            
            if (newReps >= 3) {
                Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
                Speech.speak("Chính xác! Bạn đã hoàn thành xuất sắc.", { language: 'vi' });
                handleComplete();
            } else {
                Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
                Speech.speak(`Chính xác, lần ${newReps}`, { language: 'vi' });
                // Lock and trigger countdown
                setIsLocked(true);
                setLockCountdown(3);
            }
        } else if (predictedNorm !== targetWordNormalized && prediction !== "Wait..." && prediction !== "IDLE" && confidence >= 0.75) {
            // Check if this wrong prediction is the same as the last one to filter out scattered noise
            if (prediction === lastWrongWord.current) {
                consecutiveWrongCount.current += 1;
            } else {
                lastWrongWord.current = prediction;
                consecutiveWrongCount.current = 1;
            }
            
            // Only trigger feedback if we have at least 3 consecutive wrong predictions of the same word (and high confidence)
            if (consecutiveWrongCount.current >= 3) {
                const wrongWordFriendly = getFriendlyName(prediction);
                const targetWordFriendly = getFriendlyName(lessonTitle);
                const targetInfo = FEEDBACK_DICT[targetWordNormalized];
                
                Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
                
                const now = Date.now();
                if (now - lastSpeechTimeRef.current > 5000) {
                    lastSpeechTimeRef.current = now;
                    Speech.speak(`Chưa đúng, bạn làm giống từ ${wrongWordFriendly}`, { language: 'vi' });
                }
                
                if (targetInfo) {
                    setFeedbackMessage(`Bạn đang làm ký hiệu giống "${wrongWordFriendly}". Gợi ý cho "${targetWordFriendly}": ${targetInfo.tip}`);
                } else {
                    setFeedbackMessage(`Bạn đang làm ký hiệu giống "${wrongWordFriendly}". Hãy thử lại!`);
                }
                
                // Reset and extend auto-clear feedback timer to 8 seconds
                if (feedbackTimerRef.current) {
                    clearTimeout(feedbackTimerRef.current);
                }
                feedbackTimerRef.current = setTimeout(() => {
                    setFeedbackMessage("");
                }, 8000);
                
                // Reset count to avoid warning on every single frame once stability is met
                consecutiveWrongCount.current = 0;
            }
            
            hasNewPrediction.current = false;
        } else {
            // Reset counter if prediction is IDLE, Wait... or confidence is too low
            consecutiveWrongCount.current = 0;
            lastWrongWord.current = "";
            hasNewPrediction.current = false;
        }
    }, [msgCount, prediction, confidence, reps, isLocked, isCompleted]);

    // Handle lock countdown
    useEffect(() => {
        if (isLocked && lockCountdown > 0) {
            countdownTimer.current = setTimeout(() => {
                setLockCountdown(lockCountdown - 1);
            }, 1000);
        } else if (isLocked && lockCountdown === 0) {
            setIsLocked(false);
        }
        return () => {
            if (countdownTimer.current) clearTimeout(countdownTimer.current);
        };
    }, [isLocked, lockCountdown]);

    const handleComplete = async () => {
        setIsCompleted(true);
        setIsSaving(true);
        try {
            const token = await AsyncStorage.getItem('userToken');
            const response = await fetch(`${API_BASE}/api/v1/lessons/${lessonId}/complete`, {
                method: 'POST',
                headers: {
                    'Authorization': `Bearer ${token}`,
                    'Content-Type': 'application/json'
                }
            });
            if (response.ok) {
                console.log("Progress saved successfully");
            } else {
                console.log("Failed to save progress");
            }
        } catch (error) {
            console.error("Error completing lesson:", error);
        } finally {
            setIsSaving(false);
        }
    };

    const htmlContent = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <script src="https://cdn.jsdelivr.net/npm/@mediapipe/holistic/holistic.js" crossorigin="anonymous"></script>
      <script src="https://cdn.jsdelivr.net/npm/@mediapipe/drawing_utils/drawing_utils.js" crossorigin="anonymous"></script>
      <style>
        body { margin: 0; padding: 0; overflow: hidden; background: black; }
        #video { width: 100vw; height: 100vh; object-fit: cover; transform: scaleX(-1); position: absolute; top:0; left:0; }
        #canvas { width: 100vw; height: 100vh; object-fit: cover; transform: scaleX(-1); position: absolute; top:0; left:0; z-index: 10; }
      </style>
    </head>
    <body>
      <video id="video" playsinline autoplay muted></video>
      <canvas id="canvas"></canvas>
      <script>
        const videoElement = document.getElementById('video');
        const canvasElement = document.getElementById('canvas');
        const canvasCtx = canvasElement.getContext('2d');

        const holistic = new Holistic({locateFile: (file) => {
          return "https://cdn.jsdelivr.net/npm/@mediapipe/holistic/" + file;
        }});
        holistic.setOptions({ modelComplexity: 1, smoothLandmarks: true, minDetectionConfidence: 0.5, minTrackingConfidence: 0.5 });
        
        holistic.onResults((results) => {
          canvasElement.width = videoElement.videoWidth;
          canvasElement.height = videoElement.videoHeight;
          canvasCtx.save();
          canvasCtx.clearRect(0, 0, canvasElement.width, canvasElement.height);
          drawConnectors(canvasCtx, results.poseLandmarks, POSE_CONNECTIONS, {color: 'rgba(255,255,255,0.3)', lineWidth: 2});
          drawConnectors(canvasCtx, results.leftHandLandmarks, HAND_CONNECTIONS, {color: '#7B61FF', lineWidth: 3});
          drawLandmarks(canvasCtx, results.leftHandLandmarks, {color: '#FFFFFF', lineWidth: 1, radius: 2});
          drawConnectors(canvasCtx, results.rightHandLandmarks, HAND_CONNECTIONS, {color: '#7B61FF', lineWidth: 3});
          drawLandmarks(canvasCtx, results.rightHandLandmarks, {color: '#FFFFFF', lineWidth: 1, radius: 2});
          canvasCtx.restore();

          const landmarks = {
            pose: results.poseLandmarks ? results.poseLandmarks.map(p => [p.x, p.y, p.z]) : null,
            left_hand: results.leftHandLandmarks ? results.leftHandLandmarks.map(p => [p.x, p.y, p.z]) : null,
            right_hand: results.rightHandLandmarks ? results.rightHandLandmarks.map(p => [p.x, p.y, p.z]) : null
          };
          window.ReactNativeWebView.postMessage(JSON.stringify(landmarks));
        });

        let stream;
        async function startCamera() {
          if (window.stopCamera) window.stopCamera();
          try {
            stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: 640, height: 480 } });
            videoElement.srcObject = stream;
            async function processFrame() {
              if (videoElement.paused || videoElement.ended || !stream) return;
              await holistic.send({image: videoElement});
              requestAnimationFrame(processFrame);
            }
            videoElement.onloadedmetadata = () => { videoElement.play(); processFrame(); };
          } catch (err) { window.ReactNativeWebView.postMessage(JSON.stringify({error: err.name + ": " + err.message})); }
        }
        window.startCamera = startCamera;
        window.stopCamera = function() {
          if (stream) {
            try {
              stream.getTracks().forEach(track => track.stop());
            } catch(e) {}
            stream = null;
          }
          if (videoElement) {
            videoElement.srcObject = null;
          }
        };
        startCamera();
      </script>
    </body>
    </html>
    `;

    const onMessageFromWebView = (event) => {
        if (!wsConnected || !ws.current) return;
        try {
            const msg = JSON.parse(event.nativeEvent.data);
            if (msg.error) return;
            ws.current.send(JSON.stringify(msg));
        } catch (e) { }
    };

    return (
        <SafeAreaView style={styles.container}>
            <StatusBar barStyle="dark-content" />

            {/* Header */}
            <View style={styles.header}>
                <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
                    <Ionicons name="chevron-back" size={24} color="#4317C6" />
                </TouchableOpacity>
                <Text style={styles.headerTitle}>Practice: {lessonTitle}</Text>
                <View style={{ width: 24 }} />
            </View>

            {/* Reps Progress Header */}
            <View style={styles.progressContainer}>
                <Text style={styles.progressText}>Practice Progress: {reps}/3 reps</Text>
                <View style={styles.dotsRow}>
                    {[1, 2, 3].map((num) => {
                        const isDone = reps >= num;
                        const isCurrent = reps + 1 === num && !isCompleted;
                        return (
                            <View 
                                key={num} 
                                style={[
                                    styles.dot, 
                                    isDone && styles.dotDone,
                                    isCurrent && styles.dotCurrent
                                ]}
                            >
                                {isDone ? (
                                    <Ionicons name="checkmark" size={16} color="white" />
                                ) : (
                                    <Text style={[styles.dotText, isCurrent && styles.dotTextCurrent]}>{num}</Text>
                                )}
                            </View>
                        );
                    })}
                </View>
            </View>

            {/* Camera Viewfinder */}
            <View style={styles.cameraWrapper}>
                <WebView
                    ref={webViewRef}
                    originWhitelist={['*']}
                    source={{ html: htmlContent, baseUrl: 'https://localhost' }}
                    style={styles.webView}
                    onMessage={onMessageFromWebView}
                    javaScriptEnabled={true}
                    domStorageEnabled={true}
                    mediaPlaybackRequiresUserAction={false}
                    allowsInlineMediaPlayback={true}
                    scrollEnabled={false}
                    mediaCapturePermissionGrantType="grant"
                />

                {/* Focus corners */}
                <View style={styles.focusFrame}>
                    <View style={styles.cornerTL} />
                    <View style={styles.cornerBR} />
                </View>

                {/* Feedback overlays */}
                {isLocked && (
                    <View style={styles.feedbackOverlay}>
                        <LinearGradient
                            colors={['rgba(74, 222, 128, 0.9)', 'rgba(34, 197, 94, 0.9)']}
                            style={styles.feedbackGradient}
                        >
                            <Ionicons name="checkmark-circle" size={48} color="white" />
                            <Text style={styles.feedbackTitle}>Correct! 🎉</Text>
                            <Text style={styles.feedbackSubtitle}>Prepare to repeat in {lockCountdown} seconds...</Text>
                        </LinearGradient>
                    </View>
                )}

                {/* Connection Status Overlay */}
                {!wsConnected && (
                    <View style={styles.errorOverlay}>
                        <Text style={styles.errorText}>Reconnecting to AI server...</Text>
                    </View>
                )}
            </View>

            {/* Mistake Feedback Banner */}
            {feedbackMessage !== "" && (
                <View style={styles.mistakeBanner}>
                    <Ionicons name="bulb-outline" size={20} color="#854D0E" style={{ marginRight: 8 }} />
                    <Text style={styles.mistakeText} numberOfLines={3}>{feedbackMessage}</Text>
                </View>
            )}

            {/* Prediction Indicator Card */}
            <View style={styles.infoCard}>
                <Text style={styles.targetText}>Show the sign: <Text style={styles.highlightText}>{lessonTitle}</Text></Text>
                <View style={styles.predictionRow}>
                    <View style={styles.predCol}>
                        <Text style={styles.label}>AI detected:</Text>
                        <Text style={[
                            styles.predValue,
                            normalizeWord(prediction) === targetWordNormalized && { color: '#22C55E' }
                        ]}>
                            {prediction === "IDLE" ? "Not performed" : prediction}
                        </Text>
                    </View>
                    <View style={styles.predCol}>
                        <Text style={styles.label}>Confidence:</Text>
                        <Text style={styles.confidenceValue}>{Math.round(confidence * 100)}%</Text>
                    </View>
                </View>
            </View>

            {/* Completion Victory Modal */}
            {isCompleted && (
                <View style={styles.victoryOverlay}>
                    <View style={styles.victoryCard}>
                        {isSaving ? (
                            <ActivityIndicator size="large" color="#7B61FF" />
                        ) : (
                            <>
                                <LinearGradient
                                    colors={['#7B61FF', '#A78BFA']}
                                    style={styles.victoryHeaderIcon}
                                >
                                    <Ionicons name="trophy" size={40} color="white" />
                                </LinearGradient>
                                <Text style={styles.victoryTitle}>Congratulations! 🎉</Text>
                                <Text style={styles.victoryBody}>
                                    You have successfully completed 3 repetitions of sign "{lessonTitle}".
                                </Text>
                                <View style={styles.xpCard}>
                                    <Ionicons name="flash" size={20} color="#EAB308" />
                                    <Text style={styles.xpText}>+30 XP Experience</Text>
                                </View>
                                <TouchableOpacity 
                                    style={styles.victoryBtn}
                                    onPress={() => navigation.goBack()}
                                >
                                    <LinearGradient
                                        colors={['#7B61FF', '#A78BFA']}
                                        style={styles.victoryBtnGradient}
                                    >
                                        <Text style={styles.victoryBtnText}>Back to Lesson</Text>
                                    </LinearGradient>
                                </TouchableOpacity>
                            </>
                        )}
                    </View>
                </View>
            )}
        </SafeAreaView>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: '#FDF8FF' },
    header: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 20,
        paddingVertical: 15,
        backgroundColor: '#FFF',
        borderBottomWidth: 1,
        borderBottomColor: '#F1F2F6'
    },
    backBtn: { padding: 4 },
    headerTitle: { fontSize: 18, fontWeight: '700', color: '#2D3436' },
    
    // Reps Progress
    progressContainer: {
        paddingHorizontal: 20,
        paddingVertical: 15,
        backgroundColor: '#FFF',
        alignItems: 'center',
        borderBottomLeftRadius: 25,
        borderBottomRightRadius: 25,
        elevation: 2,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.05,
        shadowRadius: 5
    },
    progressText: { fontSize: 14, fontWeight: '600', color: '#636E72', marginBottom: 10 },
    dotsRow: { flexDirection: 'row', gap: 15, justifyContent: 'center' },
    dot: {
        width: 32,
        height: 32,
        borderRadius: 16,
        backgroundColor: '#F1F2F6',
        justifyContent: 'center',
        alignItems: 'center',
        borderWidth: 1,
        borderColor: '#E4E5EA'
    },
    dotDone: { backgroundColor: '#22C55E', borderColor: '#22C55E' },
    dotCurrent: { backgroundColor: '#7B61FF', borderColor: '#7B61FF', transform: [{ scale: 1.1 }] },
    dotText: { fontSize: 13, fontWeight: '700', color: '#B2BEC3' },
    dotTextCurrent: { color: '#FFF' },

    // Camera Wrapper
    cameraWrapper: {
        flex: 1,
        margin: 15,
        borderRadius: 25,
        overflow: 'hidden',
        position: 'relative',
        backgroundColor: '#000',
    },
    webView: { flex: 1 },
    
    // Focus Frame
    focusFrame: {
        position: 'absolute',
        top: '10%',
        left: '10%',
        right: '10%',
        bottom: '10%',
        borderWidth: 2,
        borderColor: 'rgba(123, 97, 255, 0.4)',
        borderRadius: 20,
        zIndex: 5,
    },
    cornerTL: { position: 'absolute', top: -2, left: -2, width: 30, height: 30, borderTopWidth: 4, borderLeftWidth: 4, borderColor: '#7B61FF', borderTopLeftRadius: 15 },
    cornerBR: { position: 'absolute', bottom: -2, right: -2, width: 30, height: 30, borderBottomWidth: 4, borderRightWidth: 4, borderColor: '#7B61FF', borderBottomRightRadius: 15 },

    // Feedback Overlay
    feedbackOverlay: {
        ...StyleSheet.absoluteFillObject,
        justifyContent: 'center',
        alignItems: 'center',
        zIndex: 50,
    },
    feedbackGradient: {
        padding: 25,
        borderRadius: 20,
        alignItems: 'center',
        width: '80%',
        elevation: 5
    },
    feedbackTitle: { fontSize: 22, fontWeight: '800', color: 'white', marginTop: 10 },
    feedbackSubtitle: { fontSize: 13, color: 'rgba(255,255,255,0.9)', marginTop: 5, textAlign: 'center' },

    // Connection Error Overlay
    errorOverlay: { position: 'absolute', top: 15, alignSelf: 'center', backgroundColor: 'rgba(255, 59, 48, 0.9)', paddingHorizontal: 15, paddingVertical: 6, borderRadius: 20, zIndex: 100 },
    errorText: { color: '#fff', fontSize: 12, fontWeight: 'bold' },

    // Info Card
    infoCard: {
        backgroundColor: '#FFF',
        marginHorizontal: 15,
        marginBottom: 15,
        padding: 15,
        borderRadius: 20,
        elevation: 3,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.05,
        shadowRadius: 10
    },
    targetText: { fontSize: 15, fontWeight: '600', color: '#2D3436', marginBottom: 12, textAlign: 'center' },
    highlightText: { color: '#7B61FF', fontWeight: '800', fontSize: 18 },
    predictionRow: { flexDirection: 'row', justifyContent: 'space-between', borderTopWidth: 1, borderTopColor: '#F1F2F6', paddingTop: 10 },
    predCol: { flex: 1, alignItems: 'center' },
    label: { fontSize: 11, color: '#B2BEC3', fontWeight: '600', textTransform: 'uppercase', marginBottom: 4 },
    predValue: { fontSize: 16, fontWeight: '700', color: '#2D3436' },
    confidenceValue: { fontSize: 16, fontWeight: '700', color: '#6C5CE7' },

    // Victory Screen
    victoryOverlay: {
        ...StyleSheet.absoluteFillObject,
        backgroundColor: 'rgba(0,0,0,0.6)',
        justifyContent: 'center',
        alignItems: 'center',
        zIndex: 1000
    },
    victoryCard: {
        backgroundColor: 'white',
        width: width * 0.85,
        padding: 25,
        borderRadius: 30,
        alignItems: 'center',
        elevation: 10
    },
    victoryHeaderIcon: {
        width: 70,
        height: 70,
        borderRadius: 35,
        justifyContent: 'center',
        alignItems: 'center',
        marginBottom: 15
    },
    victoryTitle: { fontSize: 24, fontWeight: '800', color: '#2D3436', marginBottom: 10 },
    victoryBody: { fontSize: 14, color: '#636E72', textAlign: 'center', lineHeight: 20, marginBottom: 20 },
    xpCard: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: '#FEF9C3',
        paddingHorizontal: 15,
        paddingVertical: 8,
        borderRadius: 15,
        gap: 8,
        marginBottom: 25
    },
    xpText: { fontSize: 14, fontWeight: '700', color: '#CA8A04' },
    victoryBtn: { width: '100%' },
    victoryBtnGradient: {
        width: '100%',
        paddingVertical: 14,
        borderRadius: 20,
        alignItems: 'center'
    },
    victoryBtnText: { color: 'white', fontSize: 16, fontWeight: '700' },
    mistakeBanner: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: '#FEF9C3',
        borderWidth: 1,
        borderColor: '#FEF08A',
        marginHorizontal: 15,
        marginBottom: 10,
        padding: 12,
        borderRadius: 15,
    },
    mistakeText: {
        flex: 1,
        fontSize: 12.5,
        fontWeight: '600',
        color: '#854D0E',
        lineHeight: 18,
    }
});
