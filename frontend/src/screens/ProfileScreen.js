import React, { useState, useEffect, useCallback } from "react";
import {
  View,
  Text,
  TouchableOpacity,
  SafeAreaView,
  Image,
  ScrollView,
  Alert,
  Switch,
  StatusBar,
  Modal,
} from "react-native";
import { Ionicons, MaterialCommunityIcons, Feather } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { CommonActions, useFocusEffect } from "@react-navigation/native";
import styles from "../styles/ProfileStyles";
import { API_BASE } from "../constants/Config";
import { notificationService } from "../services/notificationService";

export default function ProfileScreen({ navigation }) {
  const [userData, setUserData] = useState(null);
  const [isNotificationEnabled, setIsNotificationEnabled] = useState(true);
  const [badges, setBadges] = useState([]);
  const [dashboardData, setDashboardData] = useState({
    overall_percent: 0,
    completed_lessons: 0,
    total_lessons_goal: 5,
    current_streak: 0,
    total_xp: 0,
    activity: [],
    courses: [],
  });
  const [historyStats, setHistoryStats] = useState({
    today_count: 0,
    avg_confidence: 0.0,
    increase_from_yesterday: 0,
  });
  const [reminderHour, setReminderHour] = useState(20);
  const [reminderMinute, setReminderMinute] = useState(0);
  const [isTimePickerVisible, setIsTimePickerVisible] = useState(false);
  const [tempHour, setTempHour] = useState(20);
  const [tempMinute, setTempMinute] = useState(0);

  useFocusEffect(
    useCallback(() => {
      const fetchUserData = async () => {
        try {
          const token = await AsyncStorage.getItem("userToken");
          if (!token) return;

          const response = await fetch(`${API_BASE}/api/v1/users/me`, {
            headers: {
              Authorization: `Bearer ${token}`,
            },
          });

          if (response.ok) {
            const data = await response.json();
            setUserData(data);
            // Cập nhật lại AsyncStorage để đồng bộ
            await AsyncStorage.setItem("userData", JSON.stringify(data));
          } else {
            // Nếu fetch lỗi, fallback về data cũ trong storage
            const localData = await AsyncStorage.getItem("userData");
            if (localData) setUserData(JSON.parse(localData));
          }
        } catch (error) {
          console.error("Error refreshing profile data:", error);
        }
      };

      const fetchDashboardData = async () => {
        try {
          const response = await fetch(`${API_BASE}/api/v1/progress/dashboard`);
          if (response.ok) {
            const data = await response.json();
            setDashboardData(data);
          }
        } catch (error) {
          console.error("Error fetching dashboard data in profile:", error);
        }
      };

      const fetchHistoryStats = async () => {
        try {
          const response = await fetch(`${API_BASE}/api/v1/history/stats`);
          if (response.ok) {
            const data = await response.json();
            setHistoryStats(data);
          }
        } catch (error) {
          console.error("Error fetching history stats in profile:", error);
        }
      };

      const fetchAchievements = async () => {
        try {
          const token = await AsyncStorage.getItem("userToken");
          if (!token) return;
          const response = await fetch(
            `${API_BASE}/api/v1/users/achievements`,
            {
              headers: {
                Authorization: `Bearer ${token}`,
              },
            },
          );
          if (response.ok) {
            const data = await response.json();
            setBadges(data.badges || []);
          }
        } catch (error) {
          console.error("Error fetching achievements in profile:", error);
        }
      };

      const loadNotificationPreference = async () => {
        try {
          const value = await AsyncStorage.getItem("remindersEnabled");
          const savedHour = await AsyncStorage.getItem("reminderHour");
          const savedMin = await AsyncStorage.getItem("reminderMinute");

          let hr = 20;
          let mn = 0;

          if (savedHour !== null) {
            hr = parseInt(savedHour, 10);
            setReminderHour(hr);
          }
          if (savedMin !== null) {
            mn = parseInt(savedMin, 10);
            setReminderMinute(mn);
          }

          if (value !== null) {
            const isEnabled = JSON.parse(value);
            setIsNotificationEnabled(isEnabled);
            if (isEnabled) {
              const hasPermission =
                await notificationService.hasPermissionsAsync();
              if (hasPermission) {
                await notificationService.scheduleDailyReminder(hr, mn);
                let uid = 1;
                try {
                  const localData = await AsyncStorage.getItem("userData");
                  if (localData) {
                    const parsed = JSON.parse(localData);
                    uid = parsed.user_id || 1;
                  }
                } catch (e) {}
                notificationService.registerForPushNotificationsAsync(uid);
              }
            }
          }
        } catch (error) {
          console.error("Error loading notification preference:", error);
        }
      };

      fetchUserData();
      fetchDashboardData();
      fetchHistoryStats();
      fetchAchievements();
      loadNotificationPreference();
    }, []),
  );

  const toggleNotifications = async (value) => {
    if (value) {
      const hasPermission = await notificationService.requestPermissionsAsync();
      if (!hasPermission) {
        Alert.alert(
          "Permission Denied",
          "Please enable notification permissions in your device settings to receive study reminders.",
        );
        setIsNotificationEnabled(false);
        await AsyncStorage.setItem("remindersEnabled", JSON.stringify(false));
        return;
      }
      await notificationService.scheduleDailyReminder(
        reminderHour,
        reminderMinute,
      );
      const userId = userData?.user_id || 1;
      notificationService.registerForPushNotificationsAsync(userId);
    } else {
      await notificationService.cancelAllReminders();
    }

    setIsNotificationEnabled(value);
    try {
      await AsyncStorage.setItem("remindersEnabled", JSON.stringify(value));
    } catch (error) {
      console.error("Error saving notification preference:", error);
    }
  };

  const saveReminderTime = async () => {
    setReminderHour(tempHour);
    setReminderMinute(tempMinute);
    setIsTimePickerVisible(false);
    try {
      await AsyncStorage.setItem("reminderHour", tempHour.toString());
      await AsyncStorage.setItem("reminderMinute", tempMinute.toString());
      if (isNotificationEnabled) {
        await notificationService.scheduleDailyReminder(tempHour, tempMinute);
      }
    } catch (error) {
      console.error("Error saving reminder time:", error);
    }
  };

  const handleLogout = () => {
    Alert.alert("Logout", "Are you sure you want to log out?", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Logout",
        style: "destructive",
        onPress: async () => {
          await AsyncStorage.clear();
          navigation.dispatch(
            CommonActions.reset({
              index: 0,
              routes: [{ name: "Login" }],
            }),
          );
        },
      },
    ]);
  };

  const calculateLevelInfo = (totalXp) => {
    const xpPerLevel = 100;
    const level = Math.floor(totalXp / xpPerLevel) + 1;
    const xpInLevel = totalXp % xpPerLevel;
    const progressPercent = (xpInLevel / xpPerLevel) * 100;
    return { level, xpInLevel, xpPerLevel, progressPercent };
  };

  const { level, xpInLevel, xpPerLevel, progressPercent } = calculateLevelInfo(
    dashboardData?.total_xp || 0,
  );

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="dark-content" />

      <View style={styles.header}>
        <View style={styles.logoRow}>
          <Image
            source={require("../../assets/images/Logo.png")}
            style={styles.logoIcon}
            resizeMode="cover"
          />
          <Text style={styles.logoText}>PopSign</Text>
        </View>
        <TouchableOpacity onPress={() => navigation.navigate("EditProfile")}>
          <Image
            source={{
              uri:
                userData?.avatar ||
                "https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?ixlib=rb-1.2.1&auto=format&fit=crop&w=200&q=80",
            }}
            style={styles.profilePic}
          />
        </TouchableOpacity>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
      >
        <View style={styles.mainContent}>
          {/* Profile Card */}
          <View style={styles.profileCard}>
            <View style={styles.avatarWrapper}>
              <LinearGradient
                colors={["#7B61FF", "#A78BFA"]}
                style={styles.avatarGradient}
              >
                <View style={styles.avatarBorder}>
                  <Image
                    source={{
                      uri:
                        userData?.avatar ||
                        "https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?ixlib=rb-1.2.1&auto=format&fit=crop&w=200&q=80",
                    }}
                    style={styles.avatar}
                  />
                </View>
              </LinearGradient>
              <TouchableOpacity
                style={[styles.editAvatarBtn, { backgroundColor: "#7B61FF" }]}
                onPress={() => navigation.navigate("EditProfile")}
              >
                <MaterialCommunityIcons name="pencil" size={16} color="#FFF" />
              </TouchableOpacity>
            </View>

            <Text style={styles.userName}>{userData?.name || "User"}</Text>
            <Text style={styles.userSubtitle}>{userData?.email}</Text>

            <View style={styles.badgesRow}>
              <View style={styles.verifiedBadge}>
                <MaterialCommunityIcons
                  name="check-decagram"
                  size={14}
                  color="#D7CFFF"
                />
                <Text style={styles.verifiedText}>Verified Learner</Text>
              </View>
              <View style={styles.streakBadge}>
                <MaterialCommunityIcons name="fire" size={14} color="#62616D" />
                <Text style={styles.streakText}>
                  {userData?.current_streak || 0} day streak
                </Text>
              </View>
            </View>
          </View>

          {/* Progress Card */}
          <View style={styles.progressCard}>
            <View style={styles.progressHeader}>
              <Text style={styles.progressTitle}>Learning Progress</Text>
              <Text style={styles.levelBadge}>
                Level {userData?.level || 1}
              </Text>
            </View>

            <View style={styles.xpRow}>
              <Text style={styles.xpLabel}>Total Experience</Text>
              <Text style={styles.xpValue}>{userData?.total_xp || 0} XP</Text>
            </View>

            <View style={styles.progressBarBg}>
              <LinearGradient
                colors={["#7B61FF", "#A78BFA"]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={[
                  styles.progressBarFill,
                  {
                    width: `${Math.min(((userData?.total_xp % 500) / 500) * 100, 100)}%`,
                  },
                ]}
              />
            </View>

            <View style={styles.statsGrid}>
              <View style={styles.statBox}>
                <Text style={styles.statBoxLabel}>Signs Mastered</Text>
                <Text style={styles.statBoxValue}>
                  {userData?.signs_learned || 0}
                </Text>
              </View>
              <View style={styles.statBox}>
                <Text style={styles.statBoxLabel}>AI Accuracy</Text>
                <Text style={styles.statBoxValue}>
                  {Math.round(userData?.accuracy || 0)}%
                </Text>
              </View>
            </View>
          </View>

          {/* Achievement Badges */}
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Achievements</Text>
            <TouchableOpacity
              onPress={() => navigation.navigate("Leaderboard")}
            >
              <Text style={styles.seeAllBtn}>Leaderboard 🏆</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.achievementsGrid}>
            {badges.map((badge) => (
              <View
                key={badge.id}
                style={[
                  styles.achievementCard,
                  !badge.unlocked && styles.achievementCardLocked,
                ]}
              >
                <View style={styles.achievementIconBox}>
                  <Ionicons
                    name={badge.icon || "ribbon-outline"}
                    size={30}
                    color={badge.unlocked ? "#7B61FF" : "#62616D"}
                  />
                </View>
                <Text
                  style={[
                    styles.achievementName,
                    !badge.unlocked && { color: "#62616D" },
                  ]}
                  numberOfLines={1}
                >
                  {badge.title}
                </Text>
                <Text
                  style={{
                    fontSize: 10,
                    color: "#9594A5",
                    marginTop: 2,
                    fontWeight: "600",
                  }}
                >
                  {badge.progress}/{badge.target}
                </Text>
              </View>
            ))}
          </View>

          {/* Quick Settings */}
          <View style={styles.settingsCard}>
            <View style={styles.settingsGroupHeader}>
              <Text style={styles.settingsGroupTitle}>Quick Settings</Text>
            </View>

            <View style={styles.settingItem}>
              <View style={styles.settingLeft}>
                <Ionicons
                  name="notifications-outline"
                  size={22}
                  color="#484555"
                />
                <Text style={styles.settingText}>Reminders</Text>
              </View>
              <Switch
                value={isNotificationEnabled}
                onValueChange={toggleNotifications}
                trackColor={{ false: "#D1D1D6", true: "#4317C6" }}
                thumbColor={"#FFF"}
              />
            </View>

            {isNotificationEnabled && (
              <TouchableOpacity
                style={styles.settingItem}
                onPress={() => {
                  setTempHour(reminderHour);
                  setTempMinute(reminderMinute);
                  setIsTimePickerVisible(true);
                }}
              >
                <View style={styles.settingLeft}>
                  <Ionicons name="time-outline" size={22} color="#484555" />
                  <Text style={styles.settingText}>Reminder Time</Text>
                </View>
                <View style={styles.settingRight}>
                  <Text style={styles.settingValue}>
                    {`${reminderHour.toString().padStart(2, "0")}:${reminderMinute.toString().padStart(2, "0")}`}
                  </Text>
                  <Ionicons name="chevron-forward" size={16} color="#484555" />
                </View>
              </TouchableOpacity>
            )}

            <TouchableOpacity style={styles.settingItem}>
              <View style={styles.settingLeft}>
                <MaterialCommunityIcons
                  name="translate"
                  size={22}
                  color="#484555"
                />
                <Text style={styles.settingText}>Source Language</Text>
              </View>
              <View style={styles.settingRight}>
                <Text style={styles.settingValue}>Vietnamese</Text>
                <Ionicons name="chevron-forward" size={16} color="#484555" />
              </View>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.settingItem, styles.settingItemLast]}
              onPress={handleLogout}
            >
              <View style={styles.settingLeft}>
                <Feather name="log-out" size={20} color="#BA1A1A" />
                <Text style={[styles.settingText, styles.logoutText]}>
                  Logout
                </Text>
              </View>
            </TouchableOpacity>
          </View>
        </View>
      </ScrollView>

      {/* Floating Action Button */}
      {/* <TouchableOpacity style={styles.fab} activeOpacity={0.8}>
        <LinearGradient
          colors={["#5331ff", "#987deb"]}
          style={styles.fabGradient}
        >
          <Ionicons name="camera" size={28} color="#FFF" />
        </LinearGradient>
      </TouchableOpacity> */}

      {/* Custom Time Picker Modal */}
      <Modal
        visible={isTimePickerVisible}
        transparent={true}
        animationType="fade"
        onRequestClose={() => setIsTimePickerVisible(false)}
      >
        <View
          style={{
            flex: 1,
            backgroundColor: "rgba(0, 0, 0, 0.5)",
            justifyContent: "center",
            alignItems: "center",
            padding: 20,
          }}
        >
          <View
            style={{
              backgroundColor: "#FFF",
              borderRadius: 24,
              width: "100%",
              maxWidth: 340,
              padding: 24,
              alignItems: "center",
              shadowColor: "#000",
              shadowOffset: { width: 0, height: 10 },
              shadowOpacity: 0.15,
              shadowRadius: 20,
              elevation: 10,
            }}
          >
            <Text
              style={{
                fontSize: 18,
                fontWeight: "700",
                color: "#1C1B1F",
                marginBottom: 20,
              }}
            >
              Select Reminder Time
            </Text>

            {/* Spinner Selector */}
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "center",
                marginBottom: 24,
              }}
            >
              {/* Hour Column */}
              <View style={{ alignItems: "center" }}>
                <TouchableOpacity
                  onPress={() => setTempHour((prev) => (prev + 1) % 24)}
                  style={{ padding: 10 }}
                >
                  <Ionicons name="chevron-up" size={28} color="#7B61FF" />
                </TouchableOpacity>
                <Text
                  style={{
                    fontSize: 48,
                    fontWeight: "700",
                    color: "#4317C6",
                    marginVertical: 5,
                    minWidth: 60,
                    textAlign: "center",
                  }}
                >
                  {tempHour.toString().padStart(2, "0")}
                </Text>
                <TouchableOpacity
                  onPress={() => setTempHour((prev) => (prev - 1 + 24) % 24)}
                  style={{ padding: 10 }}
                >
                  <Ionicons name="chevron-down" size={28} color="#7B61FF" />
                </TouchableOpacity>
              </View>

              {/* Separator */}
              <Text
                style={{
                  fontSize: 40,
                  fontWeight: "700",
                  color: "#4317C6",
                  marginHorizontal: 15,
                  paddingBottom: 5,
                }}
              >
                :
              </Text>

              {/* Minute Column */}
              <View style={{ alignItems: "center" }}>
                <TouchableOpacity
                  onPress={() => setTempMinute((prev) => (prev + 1) % 60)}
                  style={{ padding: 10 }}
                >
                  <Ionicons name="chevron-up" size={28} color="#7B61FF" />
                </TouchableOpacity>
                <Text
                  style={{
                    fontSize: 48,
                    fontWeight: "700",
                    color: "#4317C6",
                    marginVertical: 5,
                    minWidth: 60,
                    textAlign: "center",
                  }}
                >
                  {tempMinute.toString().padStart(2, "0")}
                </Text>
                <TouchableOpacity
                  onPress={() => setTempMinute((prev) => (prev - 1 + 60) % 60)}
                  style={{ padding: 10 }}
                >
                  <Ionicons name="chevron-down" size={28} color="#7B61FF" />
                </TouchableOpacity>
              </View>
            </View>

            {/* Presets Title */}
            <Text
              style={{
                fontSize: 12,
                fontWeight: "600",
                color: "#7C7A84",
                marginBottom: 8,
                alignSelf: "flex-start",
              }}
            >
              QUICK PRESETS
            </Text>

            {/* Presets grid */}
            <View
              style={{
                flexDirection: "row",
                flexWrap: "wrap",
                justifyContent: "space-between",
                width: "100%",
                marginBottom: 28,
              }}
            >
              {[
                { label: "08:00 AM", h: 8, m: 0 },
                { label: "12:00 PM", h: 12, m: 0 },
                { label: "08:00 PM", h: 20, m: 0 },
                { label: "09:00 PM", h: 21, m: 0 },
              ].map((preset, idx) => (
                <TouchableOpacity
                  key={idx}
                  onPress={() => {
                    setTempHour(preset.h);
                    setTempMinute(preset.m);
                  }}
                  style={{
                    backgroundColor: "#F3F0FF",
                    borderRadius: 12,
                    paddingVertical: 8,
                    paddingHorizontal: 12,
                    width: "47%",
                    marginBottom: 10,
                    alignItems: "center",
                  }}
                >
                  <Text
                    style={{
                      fontSize: 13,
                      fontWeight: "600",
                      color: "#4317C6",
                    }}
                  >
                    {preset.label}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            {/* Action buttons */}
            <View
              style={{
                flexDirection: "row",
                justifyContent: "flex-end",
                width: "100%",
              }}
            >
              <TouchableOpacity
                onPress={() => setIsTimePickerVisible(false)}
                style={{
                  paddingVertical: 12,
                  paddingHorizontal: 20,
                  borderRadius: 12,
                  marginRight: 10,
                }}
              >
                <Text
                  style={{ color: "#484555", fontWeight: "600", fontSize: 15 }}
                >
                  Cancel
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={saveReminderTime}
                style={{
                  backgroundColor: "#7B61FF",
                  paddingVertical: 12,
                  paddingHorizontal: 24,
                  borderRadius: 12,
                  shadowColor: "#7B61FF",
                  shadowOffset: { width: 0, height: 4 },
                  shadowOpacity: 0.2,
                  shadowRadius: 8,
                  elevation: 2,
                }}
              >
                <Text
                  style={{ color: "#FFF", fontWeight: "600", fontSize: 15 }}
                >
                  Save
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}
