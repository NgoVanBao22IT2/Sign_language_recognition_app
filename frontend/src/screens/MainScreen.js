import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Text, View, ActivityIndicator, TouchableOpacity, Image, Alert } from 'react-native';
import { WebView } from 'react-native-webview';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Speech from 'expo-speech';
import * as Haptics from 'expo-haptics';
import * as ImagePicker from 'expo-image-picker';
import { Ionicons } from '@expo/vector-icons';
import { styles } from '../styles/AppStyles';
import { API_BASE } from '../constants/Config';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFocusEffect, useIsFocused } from '@react-navigation/native';

// --- ĐỊA CHỈ SERVER ---
// Tự động chuyển đổi http/https sang ws/wss
const WS_URL = API_BASE.replace('http', 'ws') + '/api/v1/recognition/ws';

export default function MainScreen({ navigation }) {
    const isFocused = useIsFocused();
    const [prediction, setPrediction] = useState('Wait...');
    const [confidence, setConfidence] = useState(0);
    const [sentence, setSentence] = useState([]);
    const [translation, setTranslation] = useState('');
    const [wsConnected, setWsConnected] = useState(false);
    const [targetLang, setTargetLang] = useState('vi'); // 'vi' hoặc 'en'
    const [isTranslating, setIsTranslating] = useState(false);
    const [isUploading, setIsUploading] = useState(false);
    const [user, setUser] = useState(null);
    const [isRecording, setIsRecording] = useState(false);
    const ws = useRef(null);
    const webViewRef = useRef(null);

    const fetchUserData = async () => {
        try {
            const token = await AsyncStorage.getItem('userToken');
            if (!token) return;

            const response = await fetch(`${API_BASE}/api/v1/users/me`, {
                headers: {
                    'Authorization': `Bearer ${token}`
                }
            });
            if (response.ok) {
                const data = await response.json();
                setUser(data);
            }
        } catch (error) {
            console.error("Error fetching user data:", error);
        }
    };

    // Stop speech when screen is blurred (navigated away) or unmounted
    useEffect(() => {
        if (navigation) {
            const unsubscribe = navigation.addListener('blur', () => {
                Speech.stop();
            });
            return () => {
                unsubscribe();
                Speech.stop();
            };
        }
    }, [navigation]);

    useEffect(() => {
        if (isFocused) {
            webViewRef.current?.injectJavaScript('if (window.startCamera) window.startCamera(); true;');
        } else {
            webViewRef.current?.injectJavaScript('if (window.stopCamera) window.stopCamera(); true;');
        }
    }, [isFocused]);



    useFocusEffect(
        useCallback(() => {
            fetchUserData();
        }, [])
    );

    // --- Khởi tạo WebSocket ---
    useEffect(() => {
        const connectWS = () => {
            ws.current = new WebSocket(WS_URL);
            ws.current.onopen = () => setWsConnected(true);
            ws.current.onmessage = (e) => {
                try {
                    const data = JSON.parse(e.data);
                    // Luôn cập nhật trạng thái, không dùng IF để tránh bỏ sót chuỗi rỗng
                    if (data.prediction !== undefined) setPrediction(data.prediction);
                    if (data.confidence !== undefined) setConfidence(data.confidence);
                    if (data.sentence !== undefined) setSentence(data.sentence);
                    if (data.translation !== undefined && data.translation !== "") setTranslation(data.translation);

                    if (data.status === "translating") {
                        setIsTranslating(true);
                    } else {
                        setIsTranslating(false);
                    }
                } catch (err) { console.error("WS Parse Error:", err); }
            };
            ws.current.onclose = () => {
                setWsConnected(false);
                setTimeout(connectWS, 3000);
            };
        };
        connectWS();
        return () => ws.current?.close();
    }, []);

    // --- Rung phản hồi khi thêm từ mới vào câu và xóa câu dịch cũ ---
    useEffect(() => {
        if (sentence.length > 0) {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        }
        setTranslation("");
    }, [sentence.length]);

    // --- Hàm xử lý đọc văn bản ---
    const speakText = (text) => {
        if (!text || text.includes("...") || text.toLowerCase().includes("error") || text.toLowerCase().includes("lỗi")) return;

        Speech.speak(text, {
            language: targetLang === 'vi' ? 'vi-VN' : 'en-US',
            pitch: 1.0,
            rate: 1.0,
        });
    };


    // --- Tự động đọc câu khi dịch xong ---
    useEffect(() => {
        if (translation && !isTranslating && isFocused) {
            speakText(translation);
        }
    }, [translation, isTranslating, isFocused]);

    const sendCommand = (cmd, extraData = {}) => {
        if (ws.current && wsConnected) {
            ws.current.send(JSON.stringify({ command: cmd, ...extraData }));

            // Xóa ngay lập tức ở frontend để tạo cảm giác mượt mà
            if (cmd === "clear_all") {
                setSentence([]);
                setTranslation("");
                setPrediction("READY");
                webViewRef.current?.injectJavaScript('if (window.resetRecording) window.resetRecording(); true;');
            }
        }
    };

    const triggerTranslationAndRecording = () => {
        if (sentence.length === 0) {
            Alert.alert("Warning", "Please perform some signs before translating!");
            return;
        }
        // Tell WebView to stop recording, which will trigger the base64 output
        webViewRef.current?.injectJavaScript('if (window.stopRecording) window.stopRecording(); true;');
    };

    const handleSaveHistoryAndTranslate = async (videoBase64) => {
        setIsTranslating(true);
        setTranslation("Translating and saving history...");

        try {
            const token = await AsyncStorage.getItem('userToken');
            const response = await fetch(`${API_BASE}/api/v1/history/`, {
                method: 'POST',
                headers: {
                    'Authorization': `Bearer ${token}`,
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    words: sentence,
                    lang: targetLang,
                    video_base64: videoBase64,
                    confidence: confidence || 1.0
                })
            });

            if (response.ok) {
                const historyItem = await response.json();
                setTranslation(historyItem.recognized_text);
                
                // Reset recorder state in WebView
                webViewRef.current?.injectJavaScript('if (window.resetRecording) window.resetRecording(); true;');
            } else {
                const errData = await response.json();
                Alert.alert("Error", errData.detail || "Failed to save history");
            }
        } catch (error) {
            console.error("Error saving history:", error);
            Alert.alert("Error", "Failed to connect to server");
        } finally {
            setIsTranslating(false);
        }
    };

    // --- NEW: Upload Video Functions ---
    const pickVideo = async () => {
        let result = await ImagePicker.launchImageLibraryAsync({
            mediaTypes: ['videos'],
            allowsEditing: true,
            quality: 0, // Nén tối đa để gửi cho nhanh
            videoExportPreset: ImagePicker.VideoExportPreset.LowQuality, // Ép iPhone nén video xuống mức thấp nhất
        });

        if (!result.canceled) {
            handleUploadVideo(result.assets[0].uri);
        }
    };

    const handleUploadVideo = async (videoUri) => {
        setIsUploading(true);
        setTranslation("Đang phân tích video...");

        try {
            const formData = new FormData();
            formData.append('file', {
                uri: videoUri,
                name: 'video.mp4',
                type: 'video/mp4',
            });
            formData.append('lang', targetLang);

            const response = await fetch(`${API_BASE}/api/v1/recognition/upload-video`, {
                method: 'POST',
                body: formData,
                headers: {
                    'Content-Type': 'multipart/form-data',
                },
            });

            const data = await response.json();
            setIsUploading(false); // Tắt vòng xoay ngay lập tức

            if (data.success) {
                setSentence(data.words);
                setTranslation(data.translation);
                // Hiện thông báo trực tiếp để chắc chắn bạn thấy kết quả
                Alert.alert("Dịch thành công", data.translation);
            } else {
                setTranslation("");
                Alert.alert("Lỗi", data.error || "Lỗi xử lý video.");
            }
        } catch (error) {
            console.error(error);
            setIsUploading(false);
            setTranslation("");
            Alert.alert("Lỗi", "Lỗi kết nối server.");
        }
    };

    const onMessageFromWebView = (event) => {
        try {
            const msg = JSON.parse(event.nativeEvent.data);
            if (msg.error) return;

            // Handle control events
            if (msg.event === 'recording_state') {
                setIsRecording(msg.state === 'recording');
                return;
            }
            if (msg.event === 'video_recorded') {
                handleSaveHistoryAndTranslate(msg.data);
                return;
            }

            // Otherwise, send landmarks to WebSocket
            if (wsConnected && ws.current) {
                ws.current.send(JSON.stringify(msg));
            }
        } catch (e) { }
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

        let stream;
        let mediaRecorder;
        let recordedChunks = [];
        let isRecording = false;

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
          drawConnectors(canvasCtx, results.leftHandLandmarks, HAND_CONNECTIONS, {color: '#6C5CE7', lineWidth: 3});
          drawLandmarks(canvasCtx, results.leftHandLandmarks, {color: '#FFFFFF', lineWidth: 1, radius: 2});
          drawConnectors(canvasCtx, results.rightHandLandmarks, HAND_CONNECTIONS, {color: '#6C5CE7', lineWidth: 3});
          drawLandmarks(canvasCtx, results.rightHandLandmarks, {color: '#FFFFFF', lineWidth: 1, radius: 2});
          canvasCtx.restore();

          // Start recording when hands are raised
          const handsVisible = !!(results.leftHandLandmarks || results.rightHandLandmarks);
          if (handsVisible && mediaRecorder && mediaRecorder.state === 'inactive' && !isRecording) {
            recordedChunks = [];
            try {
              mediaRecorder.start(1000);
              isRecording = true;
              window.ReactNativeWebView.postMessage(JSON.stringify({ event: 'recording_state', state: 'recording' }));
            } catch (e) {
              window.ReactNativeWebView.postMessage(JSON.stringify({ error: 'Failed to start recorder: ' + e.message }));
            }
          }

          const landmarks = {
            pose: results.poseLandmarks ? results.poseLandmarks.map(p => [p.x, p.y, p.z]) : null,
            left_hand: results.leftHandLandmarks ? results.leftHandLandmarks.map(p => [p.x, p.y, p.z]) : null,
            right_hand: results.rightHandLandmarks ? results.rightHandLandmarks.map(p => [p.x, p.y, p.z]) : null
          };
          window.ReactNativeWebView.postMessage(JSON.stringify(landmarks));
        });

        window.stopRecording = function() {
          if (mediaRecorder && mediaRecorder.state !== 'inactive') {
            mediaRecorder.stop();
            isRecording = false;
            window.ReactNativeWebView.postMessage(JSON.stringify({ event: 'recording_state', state: 'stopped' }));
          } else {
            window.ReactNativeWebView.postMessage(JSON.stringify({ event: 'video_recorded', data: null }));
          }
        };

        window.resetRecording = function() {
          if (mediaRecorder && mediaRecorder.state !== 'inactive') {
            mediaRecorder.stop();
            isRecording = false;
          }
          recordedChunks = [];
          window.ReactNativeWebView.postMessage(JSON.stringify({ event: 'recording_state', state: 'idle' }));
        };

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
          if (mediaRecorder && mediaRecorder.state !== 'inactive') {
            try { mediaRecorder.stop(); } catch(e) {}
          }
          isRecording = false;
        };

        async function startCamera() {
          window.stopCamera(); // Đảm bảo dọn dẹp sạch sẽ trước khi bắt đầu lại
          
          try {
            stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: 640, height: 480 } });
            videoElement.srcObject = stream;

            let options = { mimeType: 'video/webm;codecs=vp9' };
            if (!MediaRecorder.isTypeSupported(options.mimeType)) {
              options = { mimeType: 'video/webm;codecs=vp8' };
              if (!MediaRecorder.isTypeSupported(options.mimeType)) {
                options = { mimeType: 'video/webm' };
                if (!MediaRecorder.isTypeSupported(options.mimeType)) {
                  options = { mimeType: '' };
                }
              }
            }

            mediaRecorder = new MediaRecorder(stream, options);
            mediaRecorder.ondataavailable = (event) => {
              if (event.data && event.data.size > 0) {
                recordedChunks.push(event.data);
              }
            };
            mediaRecorder.onstop = () => {
              const blob = new Blob(recordedChunks, { type: mediaRecorder.mimeType || 'video/webm' });
              const reader = new FileReader();
              reader.readAsDataURL(blob);
              reader.onloadend = () => {
                window.ReactNativeWebView.postMessage(JSON.stringify({ 
                  event: 'video_recorded', 
                  data: reader.result 
                }));
              };
              recordedChunks = [];
            };

            async function processFrame() {
              if (videoElement.paused || videoElement.ended) return;
              await holistic.send({image: videoElement});
              requestAnimationFrame(processFrame);
            }
            videoElement.onloadedmetadata = () => { videoElement.play(); processFrame(); };
          } catch (err) { window.ReactNativeWebView.postMessage(JSON.stringify({error: err.name + ": " + err.message})); }
        }
        window.startCamera = startCamera;

        startCamera();
      </script>
    </body>
    </html>
    `;

    return (
        <SafeAreaView style={styles.container}>
            {/* Header */}
            <View style={styles.header}>
                <View style={styles.profileSection}>
                    <Image
                        source={{ uri: user?.avatar || 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?ixlib=rb-1.2.1&auto=format&fit=crop&w=200&q=80' }}
                        style={styles.profilePic}
                    />
                    {/* <Text style={styles.userName}>{user?.name || 'Guest'}</Text> */}
                </View>


                {/* Language Toggle */}
                <View style={styles.langToggle}>
                    <TouchableOpacity
                        style={[styles.langBtn, targetLang === 'vi' && styles.langBtnActive]}
                        onPress={() => setTargetLang('vi')}
                    >
                        <Text style={[styles.langText, targetLang === 'vi' && styles.langTextActive]}>VI</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                        style={[styles.langBtn, targetLang === 'en' && styles.langBtnActive]}
                        onPress={() => setTargetLang('en')}
                    >
                        <Text style={[styles.langText, targetLang === 'en' && styles.langTextActive]}>EN</Text>
                    </TouchableOpacity>
                </View>

                <TouchableOpacity style={styles.settingsBtn}>
                    <Ionicons name="settings-outline" size={24} color="#636E72" />
                </TouchableOpacity>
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

                {/* REC Recording Indicator */}
                {isRecording && (
                    <View style={{
                        position: 'absolute',
                        top: 20,
                        left: 20,
                        flexDirection: 'row',
                        alignItems: 'center',
                        backgroundColor: 'rgba(0, 0, 0, 0.6)',
                        paddingHorizontal: 10,
                        paddingVertical: 5,
                        borderRadius: 12,
                        zIndex: 100
                    }}>
                        <View style={{
                            width: 8,
                            height: 8,
                            borderRadius: 4,
                            backgroundColor: '#FF3B30',
                            marginRight: 6
                        }} />
                        <Text style={{ color: '#FFF', fontSize: 11, fontWeight: 'bold' }}>REC</Text>
                    </View>
                )}

                {/* Focus Frame Overlay */}
                <View style={styles.focusFrame}>
                    <View style={styles.cornerTL} />
                    <View style={styles.cornerBR} />
                </View>

                {/* Floating Actions */}
                <View style={styles.floatingActions}>
                    <TouchableOpacity style={styles.actionBtn} onPress={() => sendCommand("clear_all")}>
                        <Ionicons name="refresh-outline" size={22} color="#6C5CE7" />
                    </TouchableOpacity>
                    <TouchableOpacity style={styles.actionBtn} onPress={pickVideo}>
                        <Ionicons name="cloud-upload-outline" size={22} color="#6C5CE7" />
                    </TouchableOpacity>
                    <TouchableOpacity style={styles.actionBtn}>
                        <Ionicons name="camera-reverse-outline" size={22} color="#6C5CE7" />
                    </TouchableOpacity>
                    <TouchableOpacity
                        style={[styles.actionBtn, styles.actionBtnPrimary]}
                        onPress={triggerTranslationAndRecording}
                    >
                        <Ionicons name="stop" size={22} color="#FFF" />
                    </TouchableOpacity>
                </View>

                {/* Connection Error Overlay */}
                {!wsConnected && (
                    <View style={styles.errorOverlay}>
                        <Text style={styles.errorText}>Server connection lost...</Text>
                    </View>
                )}
            </View>

            {/* Result Card (Floating Outside Camera) */}
            <View style={styles.resultCard}>
                <View style={styles.liveStatus}>
                    <View style={styles.statusDot} />
                    <Text style={styles.statusText}>LIVE TRANSLATION</Text>
                </View>

                <View style={styles.translationRow}>
                    {isUploading ? (
                        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
                            <ActivityIndicator size="large" color="#6C5CE7" />
                            <Text style={[styles.statusText, { marginTop: 10 }]}>Analyzing video...</Text>
                        </View>
                    ) : (
                        <>
                            <Text style={styles.translationText}>
                                {translation || (sentence.length > 0 ? sentence.join(' ') : 'Start signing to translate...')}
                            </Text>
                            <TouchableOpacity
                                style={styles.ttsBtn}
                                onPress={() => speakText(translation || (sentence.length > 0 ? sentence.join(' ') : ''))}
                            >
                                <Ionicons name="volume-medium" size={24} color="#6C5CE7" />
                            </TouchableOpacity>
                        </>
                    )}
                </View>

                {/* Waveform Visualizer (Fixed heights to prevent jitter) */}
                <View style={styles.waveformContainer}>
                    {[10, 20, 15, 25, 18, 12, 15].map((h, i) => (
                        <View
                            key={i}
                            style={[styles.waveBar, { height: h, opacity: isTranslating ? 1 : 0.4 }]}
                        />
                    ))}
                </View>
            </View>

        </SafeAreaView>
    );
}
