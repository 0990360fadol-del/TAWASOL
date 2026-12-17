// ==========================================
// TAWASOL | Authentication System
// Version 1.0
// ==========================================

import { auth, db } from "./firebase.js";

import {
createUserWithEmailAndPassword,
signInWithEmailAndPassword,
updateProfile,
signOut
} from "https://www.gstatic.com/firebasejs/13.2.0/firebase-auth.js";

import {
doc,
setDoc,
getDoc,
serverTimestamp
} from "https://www.gstatic.com/firebasejs/13.2.0/firebase-firestore.js";

const registerForm = document.getElementById("registerForm");
const loginForm = document.getElementById("loginForm");

const messageBox = document.getElementById("authMessage");

function showMessage(message, type = "error") {
if (!messageBox) return;

messageBox.textContent = message;
messageBox.className = "auth-message " + type;

}

function setLoading(button, loading, originalText) {
if (!button) return;

button.disabled = loading;
button.textContent = loading
    ? "يرجى الانتظار..."
    : originalText;

}

function getErrorMessage(error) {
const errors = {
"auth/email-already-in-use": "هذا البريد مستخدم بالفعل.",
"auth/invalid-email": "البريد الإلكتروني غير صحيح.",
"auth/weak-password": "كلمة المرور ضعيفة.",
"auth/invalid-credential": "البريد الإلكتروني أو كلمة المرور غير صحيحة.",
"auth/network-request-failed": "تحقق من اتصال الإنترنت.",
"permission-denied": "لا توجد صلاحية لتنفيذ العملية."
};

return errors[error.code] ||
    error.message ||
    "حدث خطأ غير متوقع.";

}

// ==========================================
// CREATE ACCOUNT
// ==========================================

if (registerForm) {

registerForm.addEventListener("submit", async (event) => {

    event.preventDefault();

    const button = document.getElementById("registerButton");

    const name = document.getElementById("fullName").value.trim();
    const username = document.getElementById("username").value.trim().toLowerCase();
    const email = document.getElementById("email").value.trim().toLowerCase();
    const password = document.getElementById("password").value;
    const confirmPassword = document.getElementById("confirmPassword").value;

    if (name.length < 3 || name.length > 60) {
        showMessage("يرجى إدخال اسم صحيح.");
        return;
    }

    if (!/^[a-z0-9_]{3,25}$/.test(username)) {
        showMessage("اسم المستخدم يجب أن يتكون من 3 إلى 25 حرفاً أو رقماً.");
        return;
    }

    if (password.length < 8) {
        showMessage("كلمة المرور يجب ألا تقل عن 8 أحرف.");
        return;
    }

    if (password !== confirmPassword) {
        showMessage("كلمتا المرور غير متطابقتين.");
        return;
    }

    setLoading(button, true, "إنشاء حساب جديد");

    let createdUser = null;

    try {

        // Create Firebase account
        const credential = await createUserWithEmailAndPassword(
            auth,
            email,
            password
        );

        createdUser = credential.user;

        // Set display name
        await updateProfile(createdUser, {
            displayName: name
        });

        // Create user profile
        await setDoc(doc(db, "users", createdUser.uid), {

            uid: createdUser.uid,
            name: name,
            email: createdUser.email,
            username: username,
            photoURL: "",
            bio: "",
            role: "user",
            status: "active",
            createdAt: serverTimestamp()

        });

        showMessage(
            "تم إنشاء حسابك بنجاح! مرحباً بك في تواصل.",
            "success"
        );

        setTimeout(() => {
            window.location.href = "../index.html";
        }, 1500);

    } catch (error) {

        console.error("Registration Error:", error);

        // Avoid leaving an authenticated account without a profile
        if (createdUser) {
            try {
                await signOut(auth);
            } catch (signOutError) {
                console.error(signOutError);
            }
        }

        showMessage(getErrorMessage(error));

        setLoading(button, false, "إنشاء حساب جديد");

    }

});

}

// ==========================================
// LOGIN
// ==========================================

if (loginForm) {

loginForm.addEventListener("submit", async (event) => {

    event.preventDefault();

    const button = document.getElementById("loginButton");

    const email = document.getElementById("email").value.trim().toLowerCase();
    const password = document.getElementById("password").value;

    setLoading(button, true, "تسجيل الدخول");

    try {

        const credential = await signInWithEmailAndPassword(
            auth,
            email,
            password
        );

        const user = credential.user;

        const userRef = doc(db, "users", user.uid);

        const snapshot = await getDoc(userRef);

        if (!snapshot.exists()) {

            await signOut(auth);

            showMessage(
                "ملف المستخدم غير موجود. يرجى التواصل مع الإدارة."
            );

            setLoading(button, false, "تسجيل الدخول");
            return;
        }

        const userData = snapshot.data();

        if (userData.status !== "active") {

            await signOut(auth);

            showMessage("هذا الحساب غير نشط حالياً.");

            setLoading(button, false, "تسجيل الدخول");
            return;
        }

        showMessage(
            "تم تسجيل الدخول بنجاح.",
            "success"
        );

        setTimeout(() => {
            window.location.href = "../index.html";
        }, 1000);

    } catch (error) {

        console.error("Login Error:", error);

        showMessage(getErrorMessage(error));

        setLoading(button, false, "تسجيل الدخول");

    }

});

}
