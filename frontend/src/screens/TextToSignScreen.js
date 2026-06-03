import React, { useState, useEffect, useRef } from 'react';
import {
    View,
    Text,
    TextInput,
    TouchableOpacity,
    StyleSheet,
    SafeAreaView,
    StatusBar,
    ActivityIndicator,
    ScrollView,
    Image,
    Dimensions,
    Platform
} from 'react-native';
import { WebView } from 'react-native-webview';
import { Ionicons } from '@expo/vector-icons';
import { Video } from 'expo-av';
import { LinearGradient } from 'expo-linear-gradient';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { API_BASE } from '../constants/Config';

const { width } = Dimensions.get('window');

export default function TextToSignScreen({ navigation }) {
    const [inputText, setInputText] = useState('');
    const [loading, setLoading] = useState(false);
    const [lessons, setLessons] = useState([]);
    const [currentIndex, setCurrentIndex] = useState(0);
    const [isListening, setIsListening] = useState(false);
    const [speechSupported, setSpeechSupported] = useState(true);
    const [lang, setLang] = useState('vi-VN'); // Default Vietnamese input
    const [history, setHistory] = useState([]);

    const webViewRef = useRef(null);
    const videoPlayerRef = useRef(null);
    const lastFinishedIndexRef = useRef(-1);

    // Load translation history on mount
    useEffect(() => {
        const loadHistory = async () => {
            try {
                const storedHistory = await AsyncStorage.getItem('translation_history');
                if (storedHistory) {
                    setHistory(JSON.parse(storedHistory));
                }
            } catch (error) {
                console.error("Error loading translation history:", error);
            }
        };
        loadHistory();
    }, []);

    // Auto-advance video sequence
    const onPlaybackStatusUpdate = (status) => {
        if (status.didJustFinish && !status.isLooping) {
            if (lastFinishedIndexRef.current !== currentIndex) {
                lastFinishedIndexRef.current = currentIndex;
                if (currentIndex < lessons.length - 1) {
                    setCurrentIndex(prev => prev + 1);
                }
            }
        }
    };

    const handleSearch = async (textToSearch) => {
        const text = textToSearch || inputText;
        if (!text.trim()) return;

        setLoading(true);
        setLessons([]);
        setCurrentIndex(0);
        lastFinishedIndexRef.current = -1;

        try {
            const response = await fetch(`${API_BASE}/api/v1/lessons/search-sequence?text=${encodeURIComponent(text)}`);
            const data = await response.json();
            const lessonsList = Array.isArray(data) ? data : [];
            setLessons(lessonsList);

            if (lessonsList.length > 0) {
                // Save to translation history
                const trimmedText = text.trim();
                setHistory(prev => {
                    const filtered = prev.filter(item => item.toLowerCase() !== trimmedText.toLowerCase());
                    const updated = [trimmedText, ...filtered].slice(0, 5); // Keep last 5 entries
                    AsyncStorage.setItem('translation_history', JSON.stringify(updated)).catch(err => console.log(err));
                    return updated;
                });
            }
        } catch (error) {
            console.error("Error matching sign sequence:", error);
        } finally {
            setLoading(false);
        }
    };

    const handleHistoryPress = (text) => {
        setInputText(text);
        handleSearch(text);
    };

    const clearHistory = async () => {
        try {
            setHistory([]);
            await AsyncStorage.removeItem('translation_history');
        } catch (error) {
            console.error("Error clearing translation history:", error);
        }
    };

    const toggleListening = () => {
        if (!speechSupported) return;
        
        if (isListening) {
            webViewRef.current?.postMessage(JSON.stringify({ command: 'stop' }));
        } else {
            webViewRef.current?.postMessage(JSON.stringify({ command: 'start', lang }));
        }
    };

    const onWebViewMessage = (event) => {
        try {
            const data = JSON.parse(event.nativeEvent.data);
            if (data.status === "listening") {
                setIsListening(true);
            } else if (data.status === "stopped") {
                setIsListening(false);
            } else if (data.text) {
                setInputText(data.text);
                setIsListening(false);
                handleSearch(data.text); // Perform search immediately on voice input
            } else if (data.error) {
                console.warn("STT WebView error:", data.error);
                setIsListening(false);
                if (data.error.includes("not supported")) {
                    setSpeechSupported(false);
                }
            }
        } catch (e) {
            console.log("Error reading STT WebView message:", e);
        }
    };

    const htmlContent = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
    </head>
    <body>
      <script>
        const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
        if (!SpeechRecognition) {
          window.ReactNativeWebView.postMessage(JSON.stringify({ error: "Speech recognition not supported" }));
        } else {
          const recognition = new SpeechRecognition();
          recognition.continuous = false;
          recognition.interimResults = false;
          
          recognition.onstart = () => {
            window.ReactNativeWebView.postMessage(JSON.stringify({ status: "listening" }));
          };

          recognition.onresult = (event) => {
            const text = event.results[0][0].transcript;
            window.ReactNativeWebView.postMessage(JSON.stringify({ text }));
          };

          recognition.onerror = (event) => {
            window.ReactNativeWebView.postMessage(JSON.stringify({ error: "Speech recognition error: " + event.error }));
          };

          recognition.onend = () => {
            window.ReactNativeWebView.postMessage(JSON.stringify({ status: "stopped" }));
          };

          window.addEventListener('message', (event) => {
            try {
              const data = JSON.parse(event.data);
              if (data.command === "start") {
                recognition.lang = data.lang || 'vi-VN';
                recognition.start();
              } else if (data.command === "stop") {
                recognition.stop();
              }
            } catch (e) {
              window.ReactNativeWebView.postMessage(JSON.stringify({ error: e.message }));
            }
          });
        }
      </script>
    </body>
    </html>
    `;

    const currentLesson = lessons[currentIndex];

    return (
        <SafeAreaView style={styles.container}>
            <StatusBar barStyle="dark-content" />

            {/* Hidden Speech-to-Text WebView */}
            <View style={{ height: 0, width: 0, opacity: 0 }}>
                <WebView
                    ref={webViewRef}
                    originWhitelist={['*']}
                    source={{ html: htmlContent }}
                    onMessage={onWebViewMessage}
                    javaScriptEnabled={true}
                />
            </View>

            {/* Header */}
            <View style={styles.header}>
                <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
                    <Ionicons name="chevron-back" size={24} color="#4317C6" />
                </TouchableOpacity>
                <Text style={styles.headerTitle}>Two-way Translator</Text>
                <TouchableOpacity 
                    onPress={() => {
                        setLang(prev => prev === 'vi-VN' ? 'en-US' : 'vi-VN');
                        setLessons([]);
                        setCurrentIndex(0);
                        lastFinishedIndexRef.current = -1;
                    }}
                    style={styles.langSwitch}
                >
                    <Text style={styles.langSwitchText}>{lang === 'vi-VN' ? '🇻🇳 VI' : '🇺🇸 EN'}</Text>
                </TouchableOpacity>
            </View>

            <ScrollView contentContainerStyle={styles.scrollContent}>
                {/* Input Card */}
                <View style={styles.inputCard}>
                    <Text style={styles.inputLabel}>Enter text or speak in {lang === 'vi-VN' ? 'Vietnamese' : 'English'}:</Text>
                    <View style={styles.inputRow}>
                        <TextInput
                            style={styles.textInput}
                            placeholder={lang === 'vi-VN' ? 'Ví dụ: Xin chào tôi muốn giúp...' : 'Example: Hello I want sleep...'}
                            placeholderTextColor="#A2A2B3"
                            value={inputText}
                            onChangeText={setInputText}
                            onSubmitEditing={() => handleSearch()}
                        />
                        
                        {speechSupported && (
                            <TouchableOpacity 
                                style={[styles.micBtn, isListening && styles.micBtnListening]}
                                onPress={toggleListening}
                            >
                                <Ionicons 
                                    name={isListening ? "mic" : "mic-outline"} 
                                    size={22} 
                                    color={isListening ? "white" : "#4317C6"} 
                                />
                            </TouchableOpacity>
                        )}
                    </View>

                    <TouchableOpacity style={styles.searchBtn} onPress={() => handleSearch()}>
                        <LinearGradient
                            colors={['#7B61FF', '#A78BFA']}
                            style={styles.searchBtnGradient}
                            start={{ x: 0, y: 0 }}
                            end={{ x: 1, y: 0 }}
                        >
                            <Ionicons name="swap-horizontal" size={20} color="white" />
                            <Text style={styles.searchBtnText}>Translate to Signs</Text>
                        </LinearGradient>
                    </TouchableOpacity>
                </View>

                {/* Recent History */}
                {!loading && lessons.length === 0 && history.length > 0 && (
                    <View style={styles.historyCard}>
                        <View style={styles.historyHeader}>
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                                <Ionicons name="time-outline" size={18} color="#636E72" />
                                <Text style={styles.historyTitle}>Recent Translations</Text>
                            </View>
                            <TouchableOpacity onPress={clearHistory}>
                                <Text style={styles.historyClearText}>Clear All</Text>
                            </TouchableOpacity>
                        </View>
                        <View style={styles.historyList}>
                            {history.map((item, index) => (
                                <TouchableOpacity 
                                    key={index} 
                                    style={styles.historyItem}
                                    onPress={() => handleHistoryPress(item)}
                                >
                                    <Text style={styles.historyItemText} numberOfLines={1}>
                                        {item}
                                    </Text>
                                    <Ionicons name="arrow-forward" size={14} color="#7B61FF" />
                                </TouchableOpacity>
                            ))}
                        </View>
                    </View>
                )}

                {/* Loading State */}
                {loading && (
                    <View style={styles.loadingContainer}>
                        <ActivityIndicator size="large" color="#7B61FF" />
                        <Text style={styles.loadingText}>Synthesizing signs sequence...</Text>
                    </View>
                )}

                {/* Translation Results */}
                {!loading && lessons.length > 0 && (
                    <View style={styles.resultContainer}>
                        <Text style={styles.resultTitle}>Translation Sign Sequence ({lessons.length} words):</Text>

                        {/* Sequenced Video Player */}
                        <View style={styles.videoContainer}>
                            {currentLesson && currentLesson.video_url ? (
                                <Video
                                    key={currentIndex}
                                    ref={videoPlayerRef}
                                    source={{ uri: `${API_BASE}/static/${currentLesson.video_url}` }}
                                    style={styles.videoPlayer}
                                    resizeMode="cover"
                                    shouldPlay={true}
                                    isLooping={lessons.length === 1} // Loop only if there's only 1 sign
                                    onPlaybackStatusUpdate={onPlaybackStatusUpdate}
                                />
                            ) : (
                                <Image
                                    source={{ uri: currentLesson?.thumbnail ? `${API_BASE}/static/${currentLesson.thumbnail}` : 'https://placehold.co/340x200' }}
                                    style={styles.videoPlayer}
                                />
                            )}
                            <View style={styles.currentWordOverlay}>
                                <Text style={styles.currentWordText}>{currentLesson?.title}</Text>
                            </View>
                        </View>

                        {/* Playlist Sequence List */}
                        <View style={styles.playlistContainer}>
                            {lessons.map((item, idx) => {
                                const isActive = currentIndex === idx;
                                return (
                                    <TouchableOpacity
                                        key={idx}
                                        style={[styles.playlistItem, isActive && styles.playlistItemActive]}
                                        onPress={() => {
                                            lastFinishedIndexRef.current = -1;
                                            setCurrentIndex(idx);
                                        }}
                                    >
                                        <View style={[styles.playlistNum, isActive && styles.playlistNumActive]}>
                                            {isActive ? (
                                                <Ionicons name="play" size={14} color="white" />
                                            ) : (
                                                <Text style={styles.playlistNumText}>{idx + 1}</Text>
                                            )}
                                        </View>
                                        <Text style={[styles.playlistWord, isActive && styles.playlistWordActive]}>
                                            {item.title}
                                        </Text>
                                        <Ionicons 
                                            name="chevron-forward-outline" 
                                            size={16} 
                                            color={isActive ? "#7B61FF" : "#B2BEC3"} 
                                        />
                                    </TouchableOpacity>
                                );
                            })}
                        </View>
                    </View>
                )}

                {!loading && lessons.length === 0 && inputText.trim() !== '' && (
                    <View style={styles.emptyContainer}>
                        <Ionicons name="alert-circle-outline" size={48} color="#A2A2B3" />
                        <Text style={styles.emptyText}>No matching vocabulary found for this sentence.</Text>
                        <Text style={styles.emptySub}>Try words like: Hello, thank you, friend, eat, drink, want, sleep...</Text>
                    </View>
                )}
            </ScrollView>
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
    langSwitch: {
        backgroundColor: '#F3E8FF',
        paddingHorizontal: 12,
        paddingVertical: 6,
        borderRadius: 15,
        borderWidth: 1,
        borderColor: '#E9D5FF'
    },
    langSwitchText: { fontSize: 12, fontWeight: '700', color: '#7B61FF' },
    
    scrollContent: { padding: 20, paddingBottom: 50 },
    
    // Input Card
    inputCard: {
        backgroundColor: 'white',
        borderRadius: 24,
        padding: 20,
        elevation: 3,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.05,
        shadowRadius: 10,
        marginBottom: 20
    },
    inputLabel: { fontSize: 14, fontWeight: '600', color: '#636E72', marginBottom: 12 },
    inputRow: { flexDirection: 'row', gap: 10, marginBottom: 15 },
    textInput: {
        flex: 1,
        backgroundColor: '#F8F9FA',
        borderWidth: 1.5,
        borderColor: '#E4E5EA',
        borderRadius: 15,
        paddingHorizontal: 15,
        paddingVertical: Platform.OS === 'ios' ? 12 : 8,
        fontSize: 15,
        color: '#2D3436'
    },
    micBtn: {
        width: 46,
        height: 46,
        backgroundColor: '#F3E8FF',
        borderRadius: 15,
        justifyContent: 'center',
        alignItems: 'center',
        borderWidth: 1,
        borderColor: '#E9D5FF'
    },
    micBtnListening: {
        backgroundColor: '#EF4444',
        borderColor: '#DC2626'
    },
    searchBtn: { width: '100%' },
    searchBtnGradient: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
        paddingVertical: 14,
        borderRadius: 15
    },
    searchBtnText: { color: 'white', fontSize: 16, fontWeight: '700' },

    // Loading State
    loadingContainer: { alignItems: 'center', padding: 40 },
    loadingText: { marginTop: 12, fontSize: 14, color: '#636E72', fontWeight: '500' },

    // Results
    resultContainer: {},
    resultTitle: { fontSize: 16, fontWeight: '700', color: '#2D3436', marginBottom: 15 },
    videoContainer: {
        width: '100%',
        aspectRatio: 16 / 9,
        backgroundColor: '#000',
        borderRadius: 24,
        overflow: 'hidden',
        position: 'relative',
        marginBottom: 20
    },
    videoPlayer: { width: '100%', height: '100%' },
    currentWordOverlay: {
        position: 'absolute',
        bottom: 15,
        left: 15,
        backgroundColor: 'rgba(123, 97, 255, 0.9)',
        paddingHorizontal: 15,
        paddingVertical: 6,
        borderRadius: 12
    },
    currentWordText: { color: 'white', fontSize: 14, fontWeight: '800' },

    // Playlist
    playlistContainer: { backgroundColor: 'white', borderRadius: 24, padding: 15, elevation: 2 },
    playlistItem: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingVertical: 12,
        paddingHorizontal: 10,
        borderRadius: 12,
        marginBottom: 8,
        backgroundColor: '#FDF8FF'
    },
    playlistItemActive: {
        backgroundColor: '#F3E8FF',
        borderWidth: 1,
        borderColor: '#7B61FF'
    },
    playlistNum: {
        width: 24,
        height: 24,
        borderRadius: 12,
        backgroundColor: '#E4E5EA',
        justifyContent: 'center',
        alignItems: 'center',
        marginRight: 15
    },
    playlistNumActive: { backgroundColor: '#7B61FF' },
    playlistNumText: { fontSize: 12, fontWeight: '700', color: '#636E72' },
    playlistWord: { flex: 1, fontSize: 15, fontWeight: '600', color: '#2D3436' },
    playlistWordActive: { color: '#7B61FF', fontWeight: '700' },

    // Empty state
    emptyContainer: { alignItems: 'center', padding: 40, backgroundColor: 'white', borderRadius: 24 },
    emptyText: { marginTop: 12, fontSize: 15, fontWeight: '600', color: '#2D3436', textAlign: 'center' },
    emptySub: { marginTop: 8, fontSize: 12, color: '#A2A2B3', textAlign: 'center', lineHeight: 18 },

    // History Styles
    historyCard: {
        backgroundColor: 'white',
        borderRadius: 24,
        padding: 20,
        elevation: 3,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.05,
        shadowRadius: 10,
        marginBottom: 20
    },
    historyHeader: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: 15,
        borderBottomWidth: 1,
        borderBottomColor: '#F1F2F6',
        paddingBottom: 10
    },
    historyTitle: {
        fontSize: 14,
        fontWeight: '700',
        color: '#2D3436'
    },
    historyClearText: {
        fontSize: 12,
        fontWeight: '600',
        color: '#FF6B6B'
    },
    historyList: {
        flexDirection: 'column'
    },
    historyItem: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        paddingVertical: 12,
        borderBottomWidth: 1,
        borderBottomColor: '#F8F9FA'
    },
    historyItemText: {
        fontSize: 14,
        fontWeight: '500',
        color: '#636E72',
        flex: 1
    }
});
