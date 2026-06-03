import React, { useState } from 'react';
import {
    View,
    Text,
    TextInput,
    TouchableOpacity,
    SafeAreaView,
    StatusBar,
    ScrollView,
    KeyboardAvoidingView,
    Platform,
    Modal,
    ActivityIndicator,
    Alert
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { styles } from '../styles/RegisterStyles';
import { API_BASE } from '../constants/Config';
import AsyncStorage from '@react-native-async-storage/async-storage';

const RegisterScreen = ({ navigation }) => {
    const [fullName, setFullName] = useState('');
    const [email, setEmail] = useState('');
    const [phone, setPhone] = useState('');
    const [password, setPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [agreed, setAgreed] = useState(false);
    const [loading, setLoading] = useState(false);

    // OTP Verification State
    const [showOtpModal, setShowOtpModal] = useState(false);
    const [otpCode, setOtpCode] = useState('');
    const [otpLoading, setOtpLoading] = useState(false);

    const handleRegister = async () => {
        if (!fullName || !email || !phone || !password) {
            Alert.alert("Error", "Please fill in all information.");
            return;
        }
        if (password !== confirmPassword) {
            Alert.alert("Error", "Passwords do not match.");
            return;
        }
        if (!agreed) {
            Alert.alert("Error", "You must agree to the terms of use.");
            return;
        }

        setLoading(true);
        try {
            const response = await fetch(`${API_BASE}/api/v1/auth/register`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    email: email,
                    password: password,
                    name: fullName,
                    phone: phone
                })
            });
            const data = await response.json();
            if (response.ok && data.status === 'otp_sent') {
                if (data.debug_otp) {
                    Alert.alert(
                        "OTP Sent (Dev Mode)",
                        `We have sent an OTP to ${phone}.\n[DEV MODE] Verification OTP: ${data.debug_otp}`
                    );
                } else {
                    Alert.alert("OTP Sent", `An OTP verification code has been sent to ${phone}.`);
                }
                setShowOtpModal(true);
            } else {
                Alert.alert("Registration Failed", data.detail || "Something went wrong.");
            }
        } catch (error) {
            Alert.alert("Error", "Server connection error.");
        } finally {
            setLoading(false);
        }
    };

    const handleVerifyOtp = async () => {
        if (!otpCode || otpCode.length < 6) {
            Alert.alert("Error", "Please enter a valid 6-digit OTP code.");
            return;
        }

        setOtpLoading(true);
        try {
            const response = await fetch(`${API_BASE}/api/v1/auth/verify-registration`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    phone: phone,
                    email: email,
                    otp_code: otpCode
                })
            });
            const data = await response.json();
            if (response.ok && data.status === 'success') {
                await AsyncStorage.setItem('userToken', data.access_token);
                await AsyncStorage.setItem('userData', JSON.stringify(data.user));
                setShowOtpModal(false);
                Alert.alert(
                    "Success", 
                    "Account activated successfully! Welcome to Lumina Sign.",
                    [{ text: "OK", onPress: () => navigation.replace('MainTabs') }]
                );
            } else {
                Alert.alert("Verification Failed", data.detail || "Invalid OTP code.");
            }
        } catch (error) {
            Alert.alert("Error", "Failed to verify OTP. Server error.");
        } finally {
            setOtpLoading(false);
        }
    };

    const handleResendOtp = async () => {
        try {
            const response = await fetch(`${API_BASE}/api/v1/auth/resend-otp`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    phone: phone,
                    email: email
                })
            });
            const data = await response.json();
            if (response.ok && data.status === 'otp_sent') {
                if (data.debug_otp) {
                    Alert.alert(
                        "OTP Resent (Dev Mode)",
                        `New OTP sent to ${phone}.\n[DEV MODE] Verification OTP: ${data.debug_otp}`
                    );
                } else {
                    Alert.alert("Success", "A new OTP code has been sent.");
                }
            } else {
                Alert.alert("Error", data.detail || "Failed to resend OTP.");
            }
        } catch (error) {
            Alert.alert("Error", "Server connection error.");
        }
    };

    return (
        <SafeAreaView style={styles.container}>
            <StatusBar barStyle="dark-content" />

            <View style={styles.header}>
                <Text style={styles.logoText}>SignLink</Text>
                <TouchableOpacity style={styles.profileIcon} onPress={() => navigation.navigate('Login')}>
                    <Ionicons name="person" size={20} color="#4317C6" />
                </TouchableOpacity>
            </View>

            <KeyboardAvoidingView
                behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
                style={{ flex: 1 }}
            >
                <ScrollView
                    showsVerticalScrollIndicator={false}
                    contentContainerStyle={styles.content}
                >
                    <View style={styles.card}>
                        {/* Header Info */}
                        <View style={styles.topIconSection}>
                            <View style={styles.iconBox}>
                                <Ionicons name="hand-right" size={32} color="white" />
                            </View>
                            <Text style={styles.cardTitle}>Create your account</Text>
                            <Text style={styles.cardSubtitle}>
                                Start translating sign language in{'\n'}seconds
                            </Text>
                        </View>

                        {/* Form */}
                        <View style={styles.form}>
                            {/* Full Name */}
                            <View style={styles.inputGroup}>
                                <Text style={styles.label}>Full Name</Text>
                                <View style={styles.inputWrapper}>
                                    <TextInput
                                        style={styles.input}
                                        placeholder="John Doe"
                                        placeholderTextColor="rgba(121, 117, 135, 0.50)"
                                        value={fullName}
                                        onChangeText={setFullName}
                                    />
                                </View>
                            </View>

                            {/* Email */}
                            <View style={styles.inputGroup}>
                                <Text style={styles.label}>Email Address</Text>
                                <View style={styles.inputWrapper}>
                                    <TextInput
                                        style={styles.input}
                                        placeholder="name@example.com"
                                        placeholderTextColor="rgba(121, 117, 135, 0.50)"
                                        value={email}
                                        onChangeText={setEmail}
                                        keyboardType="email-address"
                                        autoCapitalize="none"
                                    />
                                </View>
                            </View>

                            {/* Phone Number */}
                            <View style={styles.inputGroup}>
                                <Text style={styles.label}>Phone Number</Text>
                                <View style={styles.inputWrapper}>
                                    <TextInput
                                        style={styles.input}
                                        placeholder="0987654321"
                                        placeholderTextColor="rgba(121, 117, 135, 0.50)"
                                        value={phone}
                                        onChangeText={setPhone}
                                        keyboardType="phone-pad"
                                    />
                                </View>
                            </View>

                            {/* Password */}
                            <View style={styles.inputGroup}>
                                <Text style={styles.label}>Password</Text>
                                <View style={styles.inputWrapper}>
                                    <TextInput
                                        style={styles.input}
                                        placeholder="••••••••"
                                        placeholderTextColor="rgba(121, 117, 135, 0.50)"
                                        value={password}
                                        onChangeText={setPassword}
                                        secureTextEntry
                                    />
                                </View>
                            </View>

                            {/* Confirm Password */}
                            <View style={styles.inputGroup}>
                                <Text style={styles.label}>Confirm Password</Text>
                                <View style={styles.inputWrapper}>
                                    <TextInput
                                        style={styles.input}
                                        placeholder="••••••••"
                                        placeholderTextColor="rgba(121, 117, 135, 0.50)"
                                        value={confirmPassword}
                                        onChangeText={setConfirmPassword}
                                        secureTextEntry
                                    />
                                </View>
                            </View>

                            {/* Agreement */}
                            <TouchableOpacity
                                style={styles.agreementSection}
                                onPress={() => setAgreed(!agreed)}
                                activeOpacity={0.8}
                            >
                                <View style={[
                                    styles.checkbox,
                                    agreed && { backgroundColor: '#4317C6', borderColor: '#4317C6' }
                                ]}>
                                    {agreed && <Ionicons name="checkmark" size={14} color="white" />}
                                </View>
                                <View style={{ flex: 1 }}>
                                    <Text style={styles.agreementText}>
                                        I agree to the <Text style={styles.linkText}>Terms of Service</Text>{'\n'}and <Text style={styles.linkText}>Privacy Policy</Text>.
                                    </Text>
                                </View>
                            </TouchableOpacity>

                            {/* Sign Up Button */}
                            <TouchableOpacity 
                                style={[styles.signUpButton, loading && { opacity: 0.7 }]} 
                                onPress={handleRegister}
                                disabled={loading}
                            >
                                {loading ? (
                                    <ActivityIndicator color="white" size="small" />
                                ) : (
                                    <>
                                        <Text style={styles.signUpButtonText}>Sign Up</Text>
                                        <Ionicons name="arrow-forward" size={18} color="white" />
                                    </>
                                )}
                            </TouchableOpacity>
                        </View>

                        {/* Footer */}
                        <View style={styles.footerSection}>
                            <Text style={styles.footerText}>Already have an account? </Text>
                            <TouchableOpacity onPress={() => navigation.navigate('Login')}>
                                <Text style={styles.footerLink}>Log In</Text>
                            </TouchableOpacity>
                        </View>
                    </View>
                </ScrollView>
            </KeyboardAvoidingView>

            {/* OTP Verification Modal */}
            <Modal
                visible={showOtpModal}
                transparent={true}
                animationType="fade"
                onRequestClose={() => setShowOtpModal(false)}
            >
                <View style={{
                    flex: 1,
                    backgroundColor: 'rgba(0, 0, 0, 0.6)',
                    justifyContent: 'center',
                    alignItems: 'center',
                    padding: 24
                }}>
                    <View style={{
                        width: '100%',
                        backgroundColor: '#FFF',
                        borderRadius: 24,
                        padding: 24,
                        alignItems: 'center',
                        shadowColor: '#000',
                        shadowOffset: { width: 0, height: 10 },
                        shadowOpacity: 0.1,
                        shadowRadius: 20,
                        elevation: 10
                    }}>
                        <View style={{
                            width: 56,
                            height: 56,
                            borderRadius: 28,
                            backgroundColor: 'rgba(67, 23, 198, 0.1)',
                            justifyContent: 'center',
                            alignItems: 'center',
                            marginBottom: 16
                        }}>
                            <Ionicons name="shield-checkmark" size={28} color="#4317C6" />
                        </View>

                        <Text style={{
                            fontSize: 20,
                            fontWeight: 'bold',
                            color: '#1C1A24',
                            marginBottom: 8
                        }}>Verify Phone Number</Text>

                        <Text style={{
                            fontSize: 14,
                            color: '#797587',
                            textAlign: 'center',
                            marginBottom: 24,
                            lineHeight: 20
                        }}>
                            We sent a 6-digit OTP verification code to{'\n'}
                            <Text style={{ fontWeight: 'bold', color: '#4317C6' }}>{email}</Text>
                        </Text>

                        <TextInput
                            style={{
                                width: '100%',
                                height: 50,
                                borderWidth: 1.5,
                                borderColor: '#E5DEFF',
                                borderRadius: 12,
                                textAlign: 'center',
                                fontSize: 18,
                                fontWeight: 'bold',
                                letterSpacing: 6,
                                color: '#4317C6',
                                marginBottom: 20,
                                backgroundColor: '#FDF8FF'
                            }}
                            placeholder="000000"
                            placeholderTextColor="#C9C4D8"
                            keyboardType="number-pad"
                            maxLength={6}
                            value={otpCode}
                            onChangeText={setOtpCode}
                        />

                        <TouchableOpacity
                            style={{
                                width: '100%',
                                height: 50,
                                backgroundColor: '#4317C6',
                                borderRadius: 12,
                                justifyContent: 'center',
                                alignItems: 'center',
                                flexDirection: 'row',
                                marginBottom: 12
                            }}
                            onPress={handleVerifyOtp}
                            disabled={otpLoading}
                        >
                            {otpLoading ? (
                                <ActivityIndicator color="#FFF" size="small" />
                            ) : (
                                <>
                                    <Text style={{ color: '#FFF', fontWeight: 'bold', fontSize: 16, marginRight: 8 }}>
                                        Verify & Activate
                                    </Text>
                                    <Ionicons name="checkmark-circle-outline" size={20} color="#FFF" />
                                </>
                            )}
                        </TouchableOpacity>

                        <TouchableOpacity
                            style={{
                                padding: 8
                            }}
                            onPress={handleResendOtp}
                        >
                            <Text style={{
                                color: '#7B61FF',
                                fontSize: 14,
                                fontWeight: '600'
                            }}>Resend Code</Text>
                        </TouchableOpacity>
                    </View>
                </View>
            </Modal>
        </SafeAreaView>
    );
};

export default RegisterScreen;
