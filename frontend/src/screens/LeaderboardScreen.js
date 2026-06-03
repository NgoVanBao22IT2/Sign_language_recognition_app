import React, { useState, useEffect } from 'react';
import {
    View,
    Text,
    StyleSheet,
    FlatList,
    Image,
    TouchableOpacity,
    SafeAreaView,
    StatusBar,
    ActivityIndicator,
    Dimensions,
    Platform
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { API_BASE } from '../constants/Config';

const { width } = Dimensions.get('window');

export default function LeaderboardScreen({ navigation }) {
    const [leaderboard, setLeaderboard] = useState([]);
    const [loading, setLoading] = useState(true);
    const [currentUser, setCurrentUser] = useState(null);

    useEffect(() => {
        fetchLeaderboard();
    }, []);

    const fetchLeaderboard = async () => {
        try {
            setLoading(true);
            const token = await AsyncStorage.getItem('userToken');
            const headers = { 'Authorization': `Bearer ${token}` };

            // Fetch Current User first to identify them in the list
            const userRes = await fetch(`${API_BASE}/api/v1/users/me`, { headers });
            if (userRes.ok) {
                const userData = await userRes.json();
                setCurrentUser(userData);
            }

            const res = await fetch(`${API_BASE}/api/v1/users/leaderboard`, { headers });
            if (res.ok) {
                const data = await res.json();
                setLeaderboard(data.leaderboard || []);
            }
        } catch (error) {
            console.error("Error fetching leaderboard:", error);
        } finally {
            setLoading(false);
        }
    };

    // Render podium for Top 3
    const renderPodium = () => {
        const top3 = leaderboard.slice(0, 3);
        if (top3.length === 0) return null;

        // Order: 2nd place (left), 1st place (center), 3rd place (right)
        const order = [
            top3[1] ? { ...top3[1], rank: 2 } : null,
            top3[0] ? { ...top3[0], rank: 1 } : null,
            top3[2] ? { ...top3[2], rank: 3 } : null
        ].filter(Boolean);

        return (
            <View style={styles.podiumContainer}>
                {order.map((user, idx) => {
                    const isFirst = user.rank === 1;
                    const isSecond = user.rank === 2;
                    const isThird = user.rank === 3;

                    let height = 110;
                    let podiumColor = ['#E4E5EA', '#CBD5E1'];
                    let badgeColor = '#64748B';
                    let scale = 0.9;

                    if (isFirst) {
                        height = 140;
                        podiumColor = ['#FCD34D', '#F59E0B'];
                        badgeColor = '#D97706';
                        scale = 1.15;
                    } else if (isThird) {
                        height = 95;
                        podiumColor = ['#FDBA74', '#EA580C'];
                        badgeColor = '#C2410C';
                        scale = 0.85;
                    }

                    return (
                        <View 
                            key={user.user_id} 
                            style={[
                                styles.podiumCol, 
                                { transform: [{ scale }] }
                            ]}
                        >
                            {/* Avatar */}
                            <View style={styles.avatarWrapper}>
                                <Image
                                    source={{ uri: user.avatar || 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?ixlib=rb-1.2.1&auto=format&fit=crop&w=100&q=80' }}
                                    style={[
                                        styles.podiumAvatar,
                                        isFirst && styles.goldBorder,
                                        isSecond && styles.silverBorder,
                                        isThird && styles.bronzeBorder
                                    ]}
                                />
                                <View style={[styles.rankBadge, { backgroundColor: badgeColor }]}>
                                    <Text style={styles.rankBadgeText}>{user.rank}</Text>
                                </View>
                            </View>
                            
                            <Text style={styles.podiumName} numberOfLines={1}>{user.full_name}</Text>
                            <Text style={styles.podiumXP}>{user.total_xp} XP</Text>
                            
                            {/* Podium pedestal */}
                            <LinearGradient
                                colors={podiumColor}
                                style={[styles.pedestal, { height }]}
                            >
                                <Ionicons 
                                    name={isFirst ? "trophy" : isSecond ? "ribbon" : "medal"} 
                                    size={24} 
                                    color="white" 
                                />
                            </LinearGradient>
                        </View>
                    );
                })}
            </View>
        );
    };

    const renderItem = ({ item, index }) => {
        // Skip top 3 since they are in the podium
        if (index < 3) return null;

        const isMe = currentUser && item.user_id === currentUser.user_id;

        return (
            <View style={[styles.listItem, isMe && styles.myListItem]}>
                <Text style={styles.listRank}>{index + 1}</Text>
                
                <Image
                    source={{ uri: item.avatar || 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?ixlib=rb-1.2.1&auto=format&fit=crop&w=100&q=80' }}
                    style={styles.listAvatar}
                />
                
                <View style={styles.listInfo}>
                    <Text style={[styles.listName, isMe && styles.myListName]}>
                        {item.full_name} {isMe && '(You)'}
                    </Text>
                    <View style={styles.streakBadge}>
                        <Ionicons name="flame" size={14} color="#F97316" />
                        <Text style={styles.streakText}>{item.streak} days</Text>
                    </View>
                </View>
                
                <Text style={styles.listXP}>{item.total_xp} XP</Text>
            </View>
        );
    };

    return (
        <SafeAreaView style={styles.container}>
            <StatusBar barStyle="light-content" />

            {/* Top Purple Header Background */}
            <LinearGradient
                colors={['#4317C6', '#7B61FF']}
                style={styles.headerBackground}
            >
                {/* Header Navigation */}
                <View style={styles.headerNav}>
                    <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
                        <Ionicons name="chevron-back" size={24} color="white" />
                    </TouchableOpacity>
                    <Text style={styles.headerTitle}>Leaderboard</Text>
                    <View style={{ width: 24 }} />
                </View>

                {/* Podium renders inside the header section */}
                {!loading && leaderboard.length > 0 && renderPodium()}
            </LinearGradient>

            {loading ? (
                <View style={styles.loadingContainer}>
                    <ActivityIndicator size="large" color="#7B61FF" />
                    <Text style={styles.loadingText}>Fetching leaderboard...</Text>
                </View>
            ) : (
                <View style={styles.body}>
                    {leaderboard.length > 3 ? (
                        <FlatList
                            data={leaderboard}
                            keyExtractor={(item) => item.user_id.toString()}
                            renderItem={renderItem}
                            contentContainerStyle={styles.listContent}
                            showsVerticalScrollIndicator={false}
                        />
                    ) : (
                        <View style={styles.emptyContainer}>
                            <Ionicons name="people-outline" size={48} color="#B2BEC3" />
                            <Text style={styles.emptyText}>No other learners ranked yet</Text>
                        </View>
                    )}
                </View>
            )}
        </SafeAreaView>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: '#FDF8FF' },
    headerBackground: {
        paddingTop: Platform.OS === 'ios' ? 10 : 20,
        paddingBottom: 25,
        borderBottomLeftRadius: 35,
        borderBottomRightRadius: 35,
        elevation: 5,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.1,
        shadowRadius: 10
    },
    headerNav: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 20,
        marginBottom: 20
    },
    backBtn: { padding: 4 },
    headerTitle: { fontSize: 20, fontWeight: '800', color: 'white' },
    
    // Podium
    podiumContainer: {
        flexDirection: 'row',
        justifyContent: 'space-evenly',
        alignItems: 'flex-end',
        paddingHorizontal: 15,
        marginTop: 10
    },
    podiumCol: {
        alignItems: 'center',
        width: width * 0.25
    },
    avatarWrapper: {
        position: 'relative',
        marginBottom: 8
    },
    podiumAvatar: {
        width: 60,
        height: 60,
        borderRadius: 30,
        backgroundColor: '#E4E5EA'
    },
    goldBorder: { borderWidth: 3, borderColor: '#FCD34D' },
    silverBorder: { borderWidth: 3, borderColor: '#CBD5E1' },
    bronzeBorder: { borderWidth: 3, borderColor: '#FDBA74' },
    rankBadge: {
        position: 'absolute',
        bottom: -5,
        alignSelf: 'center',
        width: 20,
        height: 20,
        borderRadius: 10,
        justifyContent: 'center',
        alignItems: 'center'
    },
    rankBadgeText: { fontSize: 11, fontWeight: '850', color: 'white' },
    podiumName: { fontSize: 12, fontWeight: '700', color: 'white', marginTop: 5, textAlign: 'center' },
    podiumXP: { fontSize: 11, fontWeight: '600', color: 'rgba(255, 255, 255, 0.8)', marginBottom: 10 },
    pedestal: {
        width: '80%',
        borderRadius: 15,
        justifyContent: 'center',
        alignItems: 'center',
        opacity: 0.95
    },

    // Body & List
    body: { flex: 1, marginTop: 10 },
    listContent: { paddingHorizontal: 20, paddingBottom: 30 },
    listItem: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: 'white',
        borderRadius: 18,
        padding: 15,
        marginBottom: 10,
        elevation: 2,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.03,
        shadowRadius: 5
    },
    myListItem: {
        borderWidth: 1.5,
        borderColor: '#7B61FF',
        backgroundColor: '#F3E8FF'
    },
    listRank: { fontSize: 15, fontWeight: '700', color: '#636E72', width: 25 },
    listAvatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#E4E5EA', marginRight: 15 },
    listInfo: { flex: 1 },
    listName: { fontSize: 15, fontWeight: '650', color: '#2D3436' },
    myListName: { color: '#4317C6', fontWeight: '750' },
    streakBadge: { flexDirection: 'row', alignItems: 'center', marginTop: 4, gap: 3 },
    streakText: { fontSize: 11, color: '#636E72', fontWeight: '500' },
    listXP: { fontSize: 16, fontWeight: '800', color: '#4317C6' },

    // Loading & Empty
    loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center' },
    loadingText: { marginTop: 12, fontSize: 14, color: '#636E72', fontWeight: '500' },
    emptyContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 40 },
    emptyText: { marginTop: 12, fontSize: 15, fontWeight: '600', color: '#B2BEC3' }
});
