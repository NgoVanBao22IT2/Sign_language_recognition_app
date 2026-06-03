import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import Constants from 'expo-constants';
import { API_BASE } from '../constants/Config';

// Set global handler to show alerts when the app is in the foreground
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

// Register notification categories for interactive actions (iOS/Android)
if (Platform.OS !== 'web') {
  Notifications.setNotificationCategoryAsync('daily-reminders', [
    {
      identifier: 'learn-now',
      buttonTitle: 'Luyện tập ngay 🚀',
      options: {
        opensAppToForeground: true,
      },
    },
    {
      identifier: 'remind-later',
      buttonTitle: 'Nhắc lại sau ⏱️',
      options: {
        opensAppToForeground: false,
      },
    },
  ]);

  Notifications.setNotificationCategoryAsync('quiz-celebration', [
    {
      identifier: 'view-stats',
      buttonTitle: 'Xem Thống Kê 📈',
      options: {
        opensAppToForeground: true,
      },
    },
  ]);
}

export const notificationService = {
  // Request notification permissions
  requestPermissionsAsync: async () => {
    try {
      const { status: existingStatus } = await Notifications.getPermissionsAsync();
      let finalStatus = existingStatus;
      if (existingStatus !== 'granted') {
        const { status } = await Notifications.requestPermissionsAsync();
        finalStatus = status;
      }
      return finalStatus === 'granted';
    } catch (error) {
      console.error("Error requesting notification permissions:", error);
      return false;
    }
  },

  // Check if permissions are already granted
  hasPermissionsAsync: async () => {
    try {
      const { status } = await Notifications.getPermissionsAsync();
      return status === 'granted';
    } catch (error) {
      console.error("Error checking notification permissions:", error);
      return false;
    }
  },

  // Get raw permission status string
  getPermissionsStatus: async () => {
    try {
      const { status } = await Notifications.getPermissionsAsync();
      return status;
    } catch (error) {
      console.error("Error getting notification permission status:", error);
      return 'error';
    }
  },

  // Schedule daily reminder at a specific hour and minute
  scheduleDailyReminder: async (hour = 20, minute = 0) => {
    try {
      // First, cancel any existing reminders to prevent duplicates
      await Notifications.cancelAllScheduledNotificationsAsync();

      // Custom reminder messages
      const messages = [
        {
          title: "Lumina Sign Reminder 📚",
          body: "Đã đến giờ luyện tập ký hiệu hôm nay rồi! Giữ vững streak học tập của bạn nhé 🔥"
        },
        {
          title: "Luyện tập Lumina Sign thôi! ✨",
          body: "Chỉ cần 5 phút mỗi ngày để thành thạo ngôn ngữ ký hiệu. Học ngay thôi! 🚀"
        },
        {
          title: "Hôm nay bạn đã học chưa? 🤔",
          body: "Đừng để chuỗi ngày học bị ngắt quãng. Luyện tập nhận diện ký hiệu cùng AI ngay!"
        }
      ];

      const randomMessage = messages[Math.floor(Math.random() * messages.length)];

      if (Platform.OS === 'android') {
        await Notifications.setNotificationChannelAsync('daily-reminders', {
          name: 'Daily Reminders',
          importance: Notifications.AndroidImportance.MAX,
          vibrationPattern: [0, 250, 250, 250],
          lightColor: '#7B61FF',
        });
      }

      const id = await Notifications.scheduleNotificationAsync({
        content: {
          title: randomMessage.title,
          subtitle: "Duy trì thói quen học tập 🎯",
          body: randomMessage.body,
          sound: true,
          priority: Notifications.AndroidNotificationPriority.HIGH,
          channelId: 'daily-reminders',
          categoryIdentifier: 'daily-reminders',
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DAILY,
          hour: hour,
          minute: minute,
        },
      });

      return id;
    } catch (error) {
      console.error("Error scheduling daily reminder:", error);
      return null;
    }
  },

  // Cancel all scheduled reminders
  cancelAllReminders: async () => {
    try {
      await Notifications.cancelAllScheduledNotificationsAsync();
    } catch (error) {
      console.error("Error canceling reminders:", error);
    }
  },

  // Schedule achievement notification immediately
  scheduleAchievementNotification: async (score, total, category) => {
    try {
      const id = await Notifications.scheduleNotificationAsync({
        content: {
          title: "Thành tích học tập mới! 🎉",
          subtitle: "Hoàn thành bài thi xuất sắc 🏆",
          body: `Bạn đã đạt số điểm ${score}/${total} chủ đề ${category}! Hãy tiếp tục phát huy nhé! 🚀`,
          sound: true,
          priority: Notifications.AndroidNotificationPriority.HIGH,
          channelId: 'daily-reminders',
          categoryIdentifier: 'quiz-celebration',
        },
        trigger: null, // trigger immediately
      });
      return id;
    } catch (error) {
      console.error("Error scheduling achievement notification:", error);
      return null;
    }
  },

  // Schedule a review reminder for a difficult sign in 15 seconds
  scheduleReviewReminder: async (signName) => {
    try {
      const id = await Notifications.scheduleNotificationAsync({
        content: {
          title: "Luyện tập ký hiệu khó! 📚",
          subtitle: "Nhắc nhở ôn tập tự động 🧠",
          body: `Ký hiệu '${signName}' bạn nhận diện chưa chính xác. Hãy ôn tập ngay để nhớ lâu nhé! ✨`,
          sound: true,
          priority: Notifications.AndroidNotificationPriority.HIGH,
          channelId: 'daily-reminders',
          categoryIdentifier: 'daily-reminders',
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
          seconds: 15,
          repeats: false
        },
      });
      console.log(`Review reminder scheduled for sign: ${signName}`);
      return id;
    } catch (error) {
      console.error("Error scheduling review reminder:", error);
      return null;
    }
  },

  // Request token and register push notification with backend server
  registerForPushNotificationsAsync: async (userId) => {
    try {
      const { status: existingStatus } = await Notifications.getPermissionsAsync();
      let finalStatus = existingStatus;
      if (existingStatus !== 'granted') {
        const { status } = await Notifications.requestPermissionsAsync();
        finalStatus = status;
      }
      if (finalStatus !== 'granted') {
        console.log('Failed to get notification permission for push token!');
        return null;
      }
      
      const projectId = Constants?.expoConfig?.extra?.eas?.projectId ?? Constants?.easConfig?.projectId;
      if (!projectId) {
        console.warn("EAS Project ID not found. Remote push notification registration skipped in development.");
        return null;
      }
      const tokenData = await Notifications.getExpoPushTokenAsync({ projectId });
      const token = tokenData.data;
      console.log("Expo Push Token obtained:", token);

      const response = await fetch(`${API_BASE}/api/v1/users/push-token`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          user_id: userId || 1,
          push_token: token,
        }),
      });

      if (response.ok) {
        console.log("Push token successfully registered on server.");
      } else {
        console.warn("Failed to register push token on server:", response.status);
      }

      return token;
    } catch (error) {
      console.error("Error registering for push notifications:", error);
      return null;
    }
  },

  // Schedule a test notification in 5 seconds
  scheduleTestNotification: async () => {
    try {
      const id = await Notifications.scheduleNotificationAsync({
        content: {
          title: "Thông báo thử nghiệm Lumina Sign! 🔔",
          body: "Hệ thống thông báo cục bộ hoạt động tốt! Chúc bạn học tập vui vẻ! 🎉",
          sound: true,
          priority: Notifications.AndroidNotificationPriority.HIGH,
          channelId: 'daily-reminders',
        },
        trigger: null, // Fire immediately
      });
      console.log("Immediate test notification fired, ID:", id);
      return id;
    } catch (error) {
      console.error("Error scheduling test notification:", error);
      return null;
    }
  },

  // List all scheduled notifications in console for debugging
  listScheduledNotifications: async () => {
    try {
      const list = await Notifications.getAllScheduledNotificationsAsync();
      console.log("=== SCHEDULED NOTIFICATIONS ===");
      console.log(JSON.stringify(list, null, 2));
      console.log("===============================");
      return list;
    } catch (error) {
      console.error("Error listing scheduled notifications:", error);
      return [];
    }
  }
};
