import React, { useState, useEffect, useCallback } from 'react';
import { View, Text, ScrollView, Image, TouchableOpacity, SafeAreaView, StatusBar, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { styles } from '../styles/HomeStyles';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFocusEffect } from '@react-navigation/native';
import { API_BASE } from '../constants/Config';

const HomeScreen = ({ navigation }) => {
    const [user, setUser] = useState({ name: 'Guest' });
    const [history, setHistory] = useState([]);
    const [recommendedLessons, setRecommendedLessons] = useState([]);
    const [loading, setLoading] = useState(true);
    const [dashboard, setDashboard] = useState(null);

    useFocusEffect(
        useCallback(() => {
            fetchAllData();
        }, [])
    );

    const fetchAllData = async () => {
        try {
            setLoading(true);
            const token = await AsyncStorage.getItem('userToken');
            if (!token) {
                setLoading(false);
                return;
            }

            const headers = { 'Authorization': `Bearer ${token}` };

            // Fetch User
            const userRes = await fetch(`${API_BASE}/api/v1/users/me`, { headers });
            if (userRes.ok) setUser(await userRes.json());

            // Fetch Dashboard Stats
            const dashRes = await fetch(`${API_BASE}/api/v1/progress/dashboard`, { headers });
            if (dashRes.ok) setDashboard(await dashRes.json());

            // Fetch Recent History
            const historyRes = await fetch(`${API_BASE}/api/v1/recognition/history?limit=3`, { headers });
            if (historyRes.ok) {
                const hData = await historyRes.json();
                setHistory(Array.isArray(hData) ? hData : []);
            }

            // Fetch Recommended Lessons (just taking first 5)
            const lessonsRes = await fetch(`${API_BASE}/api/v1/lessons?limit=5`, { headers });
            if (lessonsRes.ok) {
                const lData = await lessonsRes.json();
                setRecommendedLessons(Array.isArray(lData) ? lData : []);
            }

        } catch (error) {
            console.error("Error fetching home data:", error);
        } finally {
            setLoading(false);
        }
    };

    return (
        <SafeAreaView style={styles.container}>
            <StatusBar barStyle="dark-content" />

            {/* Header */}
            <View style={styles.upperHeader}>
                <View style={styles.profileSection}>
                    <View style={styles.profileImageWrapper}>
                        <Image
                            source={{ uri: user.avatar || 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?ixlib=rb-1.2.1&auto=format&fit=crop&w=200&q=80' }}
                            style={styles.profileImage}
                        />
                    </View>
                    <View>
                        <Text style={styles.greetingText}>Welcome back,</Text>
                        <Text style={styles.nameText}>{user.name} 👋</Text>
                    </View>
                </View>
                <TouchableOpacity 
                    style={styles.settingsBtn}
                    onPress={() => navigation.navigate('EditProfile')}
                >
                    <Ionicons name="settings-outline" size={22} color="#4317C6" />
                </TouchableOpacity>
            </View>

            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 100 }}>
                <View style={styles.scrollContent}>
                    {/* Banner AI Gradient */}
                    <LinearGradient
                        colors={['#7B61FF', '#A78BFA']}
                        start={{ x: 0, y: 0 }}
                        end={{ x: 1, y: 1 }}
                        style={styles.bannerCard}
                    >
                        <View style={styles.bannerDecoration} />
                        <View style={styles.bannerTag}>
                            <View style={styles.bannerTagDot} />
                            <Text style={styles.bannerTagText}>AI LIVE TRACKING</Text>
                        </View>
                        <View>
                            <Text style={styles.bannerTitle}>Real-time Sign Language{'\n'}Recognition</Text>
                            <Text style={styles.bannerDesc}>
                                Translate hand signs to text instantly{'\n'}with advanced AI technology.
                            </Text>
                        </View>
                        <TouchableOpacity
                            style={styles.bannerBtn}
                            onPress={() => navigation.navigate('Trans')}
                        >
                            <Text style={styles.bannerBtnText}>Start Now</Text>
                            <View style={{ marginLeft: 4 }}>
                                <Ionicons name="arrow-forward" size={16} color="#4317C6" />
                            </View>
                        </TouchableOpacity>
                    </LinearGradient>

                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginBottom: 32 }}>
                        {[
                            { label: 'Recognition', icon: 'eye-outline', bg: '#F5F3FF', route: 'Trans' },
                            { label: 'Learning', icon: 'book-outline', bg: '#F5F3FF', route: 'Explore' },
                            { label: 'Translator', icon: 'swap-horizontal-outline', bg: '#F5F3FF', route: 'TextToSign' },
                            { label: 'History', icon: 'time-outline', bg: '#F5F3FF', route: 'RecognitionHistory' }
                        ].map((item, idx) => (
                            <TouchableOpacity
                                key={idx}
                                style={[styles.actionCard, { flex: 0, width: '48%' }]}
                                onPress={() => navigation.navigate(item.route)}
                            >
                                <View style={[styles.actionIconContainer, { backgroundColor: item.bg }]}>
                                    <Ionicons name={item.icon} size={22} color="#4317C6" />
                                </View>
                                <Text style={styles.actionLabel}>{item.label}</Text>
                            </TouchableOpacity>
                        ))}
                    </View>                    {/* Streak & Progress */}
                    <View style={styles.statsCard}>
                        <View style={styles.statsLeft}>
                            <View style={styles.streakRow}>
                                <Ionicons name="flame" size={18} color="#F97316" />
                                <Text style={styles.streakText}>{user.current_streak || 0} Day Streak</Text>
                            </View>
                            <Text style={styles.statsQuote}>
                                {user.current_streak > 0 
                                    ? "You're doing great! Keep it up." 
                                    : "Start your first sign today!"}
                            </Text>
                            <View style={{ flexDirection: 'row', gap: 4, height: 48, alignItems: 'flex-end', marginTop: 12 }}>
                                {dashboard?.activity ? dashboard.activity.map((day, i) => (
                                    <View 
                                        key={i}
                                        style={[
                                            styles.chartBar, 
                                            { 
                                                height: day.minutes > 0 ? Math.min(48, 10 + (day.minutes / 2)) : 8, 
                                                backgroundColor: day.active ? '#5B3CDD' : 'rgba(91, 60, 221, 0.20)' 
                                            }
                                        ]} 
                                    />
                                )) : [...Array(7)].map((_, i) => (
                                    <View key={i} style={[styles.chartBar, { height: 8, backgroundColor: 'rgba(91, 60, 221, 0.10)' }]} />
                                ))}
                            </View>
                        </View>
                        <View style={styles.progressCircle}>
                            <View style={styles.circleTrack} />
                            <View style={[
                                styles.circleFill, 
                                { 
                                    transform: [
                                        { rotate: `${Math.min(180, (user.accuracy || 0) * 1.8)}deg` }
                                    ],
                                    borderRightColor: (user.accuracy || 0) > 50 ? '#5B3CDD' : 'transparent',
                                    borderTopColor: '#5B3CDD'
                                }
                            ]} />
                            <Text style={styles.percentageText}>{Math.round(user.accuracy || 0)}%</Text>
                        </View>
                    </View>


                    {/* Recent History */}
                    <View style={styles.sectionHeader}>
                        <Text style={styles.sectionTitle}>Recent History</Text>
                        <TouchableOpacity onPress={() => navigation.navigate('RecognitionHistory')}>
                            <Text style={styles.viewAllBtn}>View All</Text>
                        </TouchableOpacity>
                    </View>
                    <View style={styles.historyList}>
                        {history.length > 0 ? history.map((item, idx) => (
                            <View key={idx} style={styles.historyItem}>
                                <View style={styles.historyLeft}>
                                    <View style={styles.historyIconBox}>
                                        <Ionicons name="language-outline" size={20} color="#4317C6" />
                                    </View>
                                    <View>
                                        <Text style={styles.historyTitle}>"{item.recognized_text}"</Text>
                                        <Text style={styles.historyTime}>
                                            {new Date(item.created_at).toLocaleDateString()} {new Date(item.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                        </Text>
                                    </View>
                                </View>
                                <TouchableOpacity style={styles.historyScanBtn}>
                                    <Ionicons name="volume-medium-outline" size={18} color="#4317C6" />
                                </TouchableOpacity>
                            </View>
                        )) : (
                            <Text style={{ textAlign: 'center', color: '#62616D', padding: 20 }}>No recent history found</Text>
                        )}
                    </View>

                    {/* Recommended Lessons */}
                    <View style={styles.sectionHeader}>
                        <Text style={styles.sectionTitle}>Recommended Lessons</Text>
                    </View>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.lessonScroll}>
                        {recommendedLessons.length > 0 ? recommendedLessons.map((item, idx) => (
                            <TouchableOpacity 
                                key={idx} 
                                style={styles.lessonCard}
                                onPress={() => navigation.navigate('LessonDetail', { lessonId: item.lesson_id })}
                            >
                                <View style={styles.lessonImageContainer}>
                                    <Image 
                                        source={{ uri: item.thumbnail || 'https://images.unsplash.com/photo-1546410531-bb4caa6b424d?ixlib=rb-1.2.1&auto=format&fit=crop&w=400&q=80' }} 
                                        style={styles.lessonImage} 
                                    />
                                    <View style={styles.lessonDifficulty}>
                                        <Text style={styles.lessonDifficultyText}>{item.difficulty || 'Easy'}</Text>
                                    </View>
                                </View>
                                <View style={styles.lessonInfo}>
                                    <Text style={styles.lessonItemTitle}>{item.title}</Text>
                                    <Text style={styles.lessonItemMeta}>{item.duration_seconds ? Math.round(item.duration_seconds / 60) : 10} mins</Text>
                                </View>
                            </TouchableOpacity>
                        )) : (
                             <Text style={{ textAlign: 'center', color: '#62616D', padding: 20 }}>No recommendations yet</Text>
                        )}
                    </ScrollView>

                </View>
            </ScrollView>

            {/* Floating FAB */}
            {/* <TouchableOpacity
                style={styles.fabContainer}
                onPress={() => navigation.navigate('Main')}
            >
                <Ionicons name="aperture-outline" size={32} color="white" />
            </TouchableOpacity> */}
        </SafeAreaView>
    );
};

export default HomeScreen;
