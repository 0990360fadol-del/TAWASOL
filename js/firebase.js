// ======================================
// TAWASOL | Firebase Configuration
// Version 1.0
// ======================================

import { initializeApp, getApps, getApp } from
"https://www.gstatic.com/firebasejs/13.2.0/firebase-app.js";

import {
    getAuth,
    setPersistence,
    browserLocalPersistence
} from
"https://www.gstatic.com/firebasejs/13.2.0/firebase-auth.js";

import { getFirestore } from
"https://www.gstatic.com/firebasejs/13.2.0/firebase-firestore.js";

// Firebase Configuration
const firebaseConfig = {
    apiKey: "AIzaSyCjnRHBj9-7RLAop5VxHctXH0-I1QzdYGs",
    authDomain: "tawasol-d71d0.firebaseapp.com",
    projectId: "tawasol-d71d0",
    storageBucket: "tawasol-d71d0.firebasestorage.app",
    messagingSenderId: "424084279272",
    appId: "1:424084279272:web:53cd0b6fed1f96917ede5d"
};

// Initialize Firebase
const app = getApps().length
    ? getApp()
    : initializeApp(firebaseConfig);

// Authentication
const auth = getAuth(app);

// Keep user signed in on the same browser
setPersistence(auth, browserLocalPersistence)
    .catch((error) => {
        console.error("Authentication persistence error:", error);
    });

// Cloud Firestore
const db = getFirestore(app);

// Export Firebase services
export { app, auth, db };
