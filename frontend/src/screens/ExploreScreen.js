import React, { useState, useEffect, useCallback } from 'react';
import {
    View,
    Text,
    ScrollView,
    TextInput,
    TouchableOpacity,
    Image,
    SafeAreaView,
    StatusBar,
    ActivityIndicator,
    Modal,
    StyleSheet,
    Dimensions
} from 'react-native';
import { Ionicons, MaterialCommunityIcons, FontAwesome5 } from '@expo/vector-icons';
import { styles } from '../styles/ExploreStyles';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFocusEffect } from '@react-navigation/native';
import { Video } from 'expo-av';
import { LinearGradient } from 'expo-linear-gradient';

import { API_BASE } from '../constants/Config';
import { FEEDBACK_DICT } from '../constants/FeedbackDictionary';

const { width } = Dimensions.get('window');

const topicConfig = {
    'Greetings': { icon: 'hand-peace', color: '#7B61FF', bg: '#F2EEFF' },
    'Family': { icon: 'users', color: '#FF6B6B', bg: '#FFF0F0' },
    'Food': { icon: 'utensils', color: '#4ECDC4', bg: '#EFFFFD' },
    'Daily Actions': { icon: 'walking', color: '#FFD93D', bg: '#FFFBEB' },
    'School': { icon: 'graduation-cap', color: '#6BCB77', bg: '#F0FFF4' },
    'Emotion': { icon: 'smile', color: '#FF9F43', bg: '#FFF5EB' },
    'Numbers': { icon: 'list-ol', color: '#54A0FF', bg: '#EBF5FF' },
    'Colors': { icon: 'palette', color: '#5F27CD', bg: '#F3EBFF' },
    'General': { icon: 'star', color: '#797587', bg: '#F1ECF9' }
};

const ExploreScreen = ({ navigation }) => {
    const [lessons, setLessons] = useState([]);
    const [categories, setCategories] = useState([]);
    const [loading, setLoading] = useState(true);
    const [searchQuery, setSearchQuery] = useState('');
    const [selectedVocabulary, setSelectedVocabulary] = useState(null);
    const [user, setUser] = useState(null);

    useFocusEffect(
        useCallback(() => {
            fetchCategories();
            fetchLessons();
            fetchUserData();
        }, [])
    );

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

    const fetchCategories = async () => {
        try {
            const token = await AsyncStorage.getItem('userToken');
            const response = await fetch(`${API_BASE}/api/v1/categories`, {
                headers: { 'Authorization': `Bearer ${token}` }
            });
            const data = await response.json();
            setCategories(Array.isArray(data) ? data : []);
        } catch (error) {
            console.error("Error fetching categories:", error);
        }
    };

    const fetchLessons = async (catId = null) => {
        setLoading(true);
        try {
            let url = `${API_BASE}/api/v1/lessons`;
            if (catId) url += `?category_id=${catId}`;

            const response = await fetch(url);
            const data = await response.json();
            setLessons(Array.isArray(data) ? data : []);
        } catch (error) {
            console.error("Error fetching lessons:", error);
            setLessons([]);
        } finally {
            setLoading(false);
        }
    };

    // Filter lessons based on search query across all 30 signs
    const filteredSearchLessons = lessons.filter(lesson => {
        if (!lesson || !lesson.title) return false;
        return lesson.title.toLowerCase().includes(searchQuery.toLowerCase());
    });

    return (
        <SafeAreaView style={styles.container}>
            <View style={styles.header}>
                <View style={styles.logoRow}>
                    <Image
                        source={require('../../assets/images/Logo.png')}
                        style={styles.logoIcon}
                        resizeMode="cover"
                    />
                    <Text style={styles.logoText}>PopSign</Text>
                </View>
                <Image
                    source={{
                        uri: user?.avatar || 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?ixlib=rb-1.2.1&auto=format&fit=crop&w=100&q=80',
                    }}
                    style={styles.profilePic}
                />
            </View>

            <ScrollView
                showsVerticalScrollIndicator={false}
                contentContainerStyle={styles.scrollViewContent}
            >
                {/* Search Bar */}
                <View style={styles.searchContainer}>
                    <Ionicons name="search-outline" size={20} color="#797587" style={styles.searchIcon} />
                    <TextInput
                        style={localStyles.searchInputField}
                        placeholder="Search vocabulary (e.g. Hello, Eat, Sleep...)"
                        placeholderTextColor="#797587"
                        value={searchQuery}
                        onChangeText={setSearchQuery}
                    />
                    {searchQuery.length > 0 && (
                        <TouchableOpacity onPress={() => setSearchQuery('')}>
                            <Ionicons name="close-circle" size={18} color="#797587" />
                        </TouchableOpacity>
                    )}
                </View>

                {searchQuery.trim() === '' ? (
                    <>
                        {/* Popular Topics Section */}
                        <View style={styles.headerWrapper}>
                            <Text style={styles.title}>Explore Lessons</Text>
                            <Text style={styles.subtitle}>Continue your sign language mastery journey.</Text>
                        </View>

                        {/* Category Cards */}
                        <View style={styles.lessonList}>
                            {loading ? (
                                <ActivityIndicator size="large" color="#4317C6" style={{ marginTop: 40 }} />
                            ) : (
                                categories.map((cat) => {
                                    const config = topicConfig[cat.category_name] || topicConfig['General'];
                                    return (
                                        <TouchableOpacity
                                            key={cat.category_id}
                                            style={styles.lessonCard}
                                            onPress={() => navigation.navigate('LessonDetail', {
                                                category_id: cat.category_id,
                                                category_name: cat.category_name
                                            })}
                                        >
                                            <View style={styles.lessonCardTop}>
                                                <View style={[styles.lessonImageContainer, { backgroundColor: config.bg, justifyContent: 'center', alignItems: 'center' }]}>
                                                    {cat.image ? (
                                                        <Image source={{ uri: cat.image }} style={styles.lessonImage} />
                                                    ) : (
                                                        <FontAwesome5 name={config.icon} size={32} color={config.color} />
                                                    )}
                                                </View>
                                                <View style={styles.lessonInfo}>
                                                    <View style={styles.badgeRow}>
                                                        <View style={styles.levelBadge}>
                                                            <Text style={styles.levelBadgeText}>BASIC</Text>
                                                        </View>
                                                        <Text style={styles.completionText}>{Math.round(cat.completion_percent || 0)}% Complete</Text>
                                                    </View>
                                                    <Text style={styles.lessonTitle}>{cat.category_name}</Text>
                                                    <Text numberOfLines={2} style={styles.lessonDesc}>
                                                        Explore the vocabulary for {cat.category_name.toLowerCase()}.
                                                    </Text>
                                                </View>
                                            </View>

                                            <View style={styles.cardStatsRow}>
                                                <View style={styles.statItem}>
                                                    <Ionicons name="book-outline" size={16} color="#484555" />
                                                    <Text style={styles.statText}>{cat.lesson_count} signs</Text>
                                                </View>
                                                <View style={styles.statItem}>
                                                    <Ionicons name="time-outline" size={16} color="#484555" />
                                                    <Text style={styles.statText}>~10 mins</Text>
                                                </View>
                                            </View>

                                            <View style={styles.progressBarBackground}>
                                                <View style={[styles.progressBarFill, { width: `${Math.min(100, cat.completion_percent || 0)}%`, backgroundColor: '#7B61FF' }]} />
                                            </View>

                                            <TouchableOpacity
                                                style={styles.startButton}
                                                onPress={() => navigation.navigate('LessonDetail', {
                                                    category_id: cat.category_id,
                                                    category_name: cat.category_name
                                                })}
                                            >
                                                <Text style={styles.startButtonText}>Start Learning</Text>
                                                <Ionicons name="play" size={14} color="white" />
                                            </TouchableOpacity>
                                        </TouchableOpacity>
                                    );
                                })
                            )}
                        </View>
                    </>
                ) : (
                    // Search Results View
                    <View style={localStyles.searchResultsContainer}>
                        <Text style={localStyles.resultsHeaderTitle}>Search Results ({filteredSearchLessons.length})</Text>

                        {filteredSearchLessons.length > 0 ? (
                            filteredSearchLessons.map((lesson) => (
                                <TouchableOpacity
                                    key={lesson.lesson_id}
                                    style={localStyles.searchResultItem}
                                    onPress={() => setSelectedVocabulary(lesson)}
                                >
                                    <View style={localStyles.searchResultIconBox}>
                                        <Ionicons name="hand-right-outline" size={22} color="#7B61FF" />
                                    </View>
                                    <View style={{ flex: 1 }}>
                                        <Text style={localStyles.searchResultWord}>{lesson.title}</Text>
                                        <Text style={localStyles.searchResultDesc} numberOfLines={1}>
                                            {FEEDBACK_DICT[lesson.title.toUpperCase()]?.description || lesson.description || 'Sign description details...'}
                                        </Text>
                                    </View>
                                    <Ionicons name="chevron-forward" size={18} color="#B2BEC3" />
                                </TouchableOpacity>
                            ))
                        ) : (
                            <View style={localStyles.noResultsBox}>
                                <Ionicons name="search" size={48} color="#D1D1D6" />
                                <Text style={localStyles.noResultsText}>No matching vocabulary signs found</Text>
                                <Text style={localStyles.noResultsSub}>Try looking up: hello, friend, sick, goodbye...</Text>
                            </View>
                        )}
                    </View>
                )}
            </ScrollView>

            {/* Dictionary Detail Modal */}
            <Modal
                visible={selectedVocabulary !== null}
                transparent={true}
                animationType="slide"
                onRequestClose={() => setSelectedVocabulary(null)}
            >
                <View style={modalStyles.modalOverlay}>
                    <View style={modalStyles.modalCard}>
                        {selectedVocabulary && (
                            <>
                                <View style={modalStyles.modalHeader}>
                                    <Text style={modalStyles.modalTitle}>{selectedVocabulary.title}</Text>
                                    <TouchableOpacity onPress={() => setSelectedVocabulary(null)}>
                                        <Ionicons name="close" size={24} color="#484555" />
                                    </TouchableOpacity>
                                </View>

                                <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={modalStyles.modalScroll}>
                                    {/* Video Player */}
                                    <View style={modalStyles.videoContainer}>
                                        {selectedVocabulary.video_url ? (
                                            <Video
                                                source={{ uri: `${API_BASE}/static/${selectedVocabulary.video_url}` }}
                                                style={modalStyles.videoPlayer}
                                                resizeMode="cover"
                                                shouldPlay={true}
                                                isLooping={true}
                                            />
                                        ) : (
                                            <Image
                                                source={{ uri: selectedVocabulary.thumbnail ? `${API_BASE}/static/${selectedVocabulary.thumbnail}` : 'https://placehold.co/300x180' }}
                                                style={modalStyles.videoPlayer}
                                            />
                                        )}
                                    </View>

                                    {/* Details */}
                                    <View style={modalStyles.detailsSection}>
                                        <Text style={modalStyles.sectionLabel}>Định nghĩa & Mô tả:</Text>
                                        <Text style={modalStyles.sectionValue}>
                                            {FEEDBACK_DICT[selectedVocabulary.title.toUpperCase()]?.description || 
                                             selectedVocabulary.description || 
                                             "Đang cập nhật..."}
                                        </Text>

                                        {FEEDBACK_DICT[selectedVocabulary.title.toUpperCase()]?.tip && (
                                            <>
                                                <Text style={modalStyles.sectionLabel}>Mẹo thực hiện:</Text>
                                                <Text style={modalStyles.tipValue}>
                                                    💡 {FEEDBACK_DICT[selectedVocabulary.title.toUpperCase()].tip}
                                                </Text>
                                            </>
                                        )}
                                    </View>
                                </ScrollView>

                                <TouchableOpacity
                                    style={modalStyles.practiceBtn}
                                    onPress={() => {
                                        const vocab = selectedVocabulary;
                                        setSelectedVocabulary(null);
                                        navigation.navigate('PracticeCamera', {
                                            lessonId: vocab.lesson_id,
                                            lessonTitle: vocab.title
                                        });
                                    }}
                                >
                                    <LinearGradient
                                        colors={['#7B61FF', '#A78BFA']}
                                        style={modalStyles.practiceBtnGradient}
                                        start={{ x: 0, y: 0 }}
                                        end={{ x: 1, y: 0 }}
                                    >
                                        <Ionicons name="videocam-outline" size={20} color="white" />
                                        <Text style={modalStyles.practiceBtnText}>Luyện tập với AI</Text>
                                    </LinearGradient>
                                </TouchableOpacity>
                            </>
                        )}
                    </View>
                </View>
            </Modal>
        </SafeAreaView>
    );
};

const localStyles = StyleSheet.create({
    searchInputField: {
        flex: 1,
        height: '100%',
        fontFamily: 'Lexend',
        fontSize: 16,
        color: '#1C1A24',
        paddingRight: 8
    },
    searchResultsContainer: {
        width: '100%',
        alignSelf: 'stretch',
        marginTop: 10
    },
    resultsHeaderTitle: {
        fontSize: 18,
        fontWeight: '750',
        color: '#2D3436',
        marginBottom: 15,
        fontFamily: 'Space Grotesk'
    },
    searchResultItem: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: 'white',
        padding: 16,
        borderRadius: 20,
        marginBottom: 12,
        borderWidth: 1,
        borderColor: '#EBE6F3',
        elevation: 2,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.02,
        shadowRadius: 5
    },
    searchResultIconBox: {
        width: 44,
        height: 44,
        backgroundColor: '#F3E8FF',
        borderRadius: 12,
        justifyContent: 'center',
        alignItems: 'center',
        marginRight: 15
    },
    searchResultWord: {
        fontSize: 16,
        fontWeight: '700',
        color: '#2D3436',
        fontFamily: 'Space Grotesk'
    },
    searchResultDesc: {
        fontSize: 12,
        color: '#636E72',
        fontFamily: 'Lexend',
        marginTop: 2
    },
    noResultsBox: {
        alignItems: 'center',
        justifyContent: 'center',
        paddingVertical: 50,
        backgroundColor: 'white',
        borderRadius: 24,
        borderWidth: 1,
        borderColor: '#EBE6F3'
    },
    noResultsText: {
        fontSize: 16,
        fontWeight: '600',
        color: '#636E72',
        marginTop: 12
    },
    noResultsSub: {
        fontSize: 12,
        color: '#B2BEC3',
        marginTop: 6,
        textAlign: 'center',
        paddingHorizontal: 20
    }
});

const modalStyles = StyleSheet.create({
    modalOverlay: {
        flex: 1,
        backgroundColor: 'rgba(0, 0, 0, 0.5)',
        justifyContent: 'flex-end'
    },
    modalCard: {
        backgroundColor: 'white',
        borderTopLeftRadius: 30,
        borderTopRightRadius: 30,
        padding: 24,
        maxHeight: '85%',
        shadowColor: '#000',
        shadowOffset: { width: 0, height: -10 },
        shadowOpacity: 0.1,
        shadowRadius: 15,
        elevation: 10
    },
    modalHeader: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        paddingBottom: 15,
        borderBottomWidth: 1,
        borderBottomColor: '#F1F2F6',
        marginBottom: 15
    },
    modalTitle: {
        fontSize: 22,
        fontWeight: '800',
        color: '#2D3436',
        fontFamily: 'Space Grotesk'
    },
    modalScroll: {
        paddingBottom: 20
    },
    videoContainer: {
        width: '100%',
        aspectRatio: 16 / 9,
        backgroundColor: '#000',
        borderRadius: 20,
        overflow: 'hidden',
        marginBottom: 20
    },
    videoPlayer: {
        width: '100%',
        height: '100%'
    },
    detailsSection: {
        marginBottom: 20
    },
    sectionLabel: {
        fontSize: 14,
        fontWeight: '700',
        color: '#4317C6',
        marginBottom: 8,
        marginTop: 12,
        fontFamily: 'Lexend'
    },
    sectionValue: {
        fontSize: 15,
        color: '#2D3436',
        lineHeight: 22,
        fontWeight: '500',
        fontFamily: 'Lexend'
    },
    tipValue: {
        fontSize: 14,
        color: '#854D0E',
        backgroundColor: '#FEF9C3',
        padding: 12,
        borderRadius: 12,
        lineHeight: 20,
        fontWeight: '600',
        borderWidth: 1,
        borderColor: '#FEF08A',
        fontFamily: 'Lexend'
    },
    practiceBtn: {
        width: '100%',
        marginTop: 10
    },
    practiceBtnGradient: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
        paddingVertical: 14,
        borderRadius: 15
    },
    practiceBtnText: {
        color: 'white',
        fontSize: 16,
        fontWeight: '700',
        fontFamily: 'Lexend'
    }
});

export default ExploreScreen;
