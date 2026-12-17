// ==========================================
// TAWASOL | User Profile
// Version 1.0
// ==========================================

import { auth, db } from "./firebase.js";

import {
    onAuthStateChanged,
    updateProfile,
    signOut
} from "https://www.gstatic.com/firebasejs/13.2.0/firebase-auth.js";

import {
    doc,
    getDoc,
    updateDoc
} from "https://www.gstatic.com/firebasejs/13.2.0/firebase-firestore.js";

// Elements
const loadingMessage = document.getElementById("loadingMessage");
const profileContent = document.getElementById("profileContent");

const profileForm = document.getElementById("profileForm");
const saveButton = document.getElementById("saveButton");
const logoutButton = document.getElementById("logoutButton");

const profileMessage = document.getElementById("profileMessage");

const profileAvatar = document.getElementById("profileAvatar");
const displayName = document.getElementById("displayName");
const displayUsername = document.getElementById("displayUsername");
const displayBio = document.getElementById("displayBio");
const displayEmail = document.getElementById("displayEmail");

const fullNameInput = document.getElementById("fullName");
const usernameInput = document.getElementById("username");
const photoURLInput = document.getElementById("photoURL");
const bioInput = document.getElementById("bio");

let currentUser = null;
let currentUserData = null;

// ==========================================
// MESSAGE
// ==========================================

function showMessage(message, type = "error") {
    profileMessage.textContent = message;
    profileMessage.className = "profile-message " + type;
}

// ==========================================
// AVATAR
// ==========================================

function getInitial(name) {
    return (name || "ت").trim().charAt(0).toUpperCase();
}

function setAvatar(url, name) {
    if (url) {
        profileAvatar.src = url;
        profileAvatar.onerror = () => {
            profileAvatar.onerror = null;
            profileAvatar.removeAttribute("src");
            profileAvatar.alt = getInitial(name);
        };
    } else {
        profileAvatar.removeAttribute("src");
        profileAvatar.alt = getInitial(name);
    }
}

// ==========================================
// LOAD PROFILE
// ==========================================

async function loadProfile(user) {
    try {
        currentUser = user;

        const userRef = doc(db, "users", user.uid);
        const snapshot = await getDoc(userRef);

        if (!snapshot.exists()) {
            throw new Error("ملف المستخدم غير موجود.");
        }

        currentUserData = snapshot.data();

        if (currentUserData.status !== "active") {
            await signOut(auth);
            window.location.href = "login.html";
            return;
        }

        const name = currentUserData.name || user.displayName || "مستخدم تواصل";
        const username = currentUserData.username || "";
        const photoURL = currentUserData.photoURL || "";
        const bio = currentUserData.bio || "";

        displayName.textContent = name;
        displayUsername.textContent = "@" + username;
        displayBio.textContent = bio || "لا توجد نبذة تعريفية حتى الآن.";
        displayEmail.textContent = user.email || "";

        fullNameInput.value = name;
        usernameInput.value = username;
        photoURLInput.value = photoURL;
        bioInput.value = bio;

        setAvatar(photoURL, name);

        loadingMessage.hidden = true;
        profileContent.hidden = false;

    } catch (error) {
        console.error("Profile Loading Error:", error);

        loadingMessage.textContent =
            error.message || "تعذر تحميل الملف الشخصي.";
    }
}

// ==========================================
// AUTH STATE
// ==========================================

onAuthStateChanged(auth, (user) => {

    if (!user) {
        window.location.href = "login.html";
        return;
    }

    loadProfile(user);

});

// ==========================================
// UPDATE PROFILE
// ==========================================

profileForm.addEventListener("submit", async (event) => {

    event.preventDefault();

    if (!currentUser || !currentUserData) {
        showMessage("يرجى الانتظار حتى تحميل بيانات الحساب.");
        return;
    }

    const name = fullNameInput.value.trim();
    const photoURL = photoURLInput.value.trim();
    const bio = bioInput.value.trim();

    if (name.length < 3 || name.length > 60) {
        showMessage("الاسم يجب أن يكون بين 3 و60 حرفاً.");
        return;
    }

    if (photoURL) {
        try {
            const parsedURL = new URL(photoURL);

            if (!["http:", "https:"].includes(parsedURL.protocol)) {
                throw new Error("Invalid URL");
            }

        } catch {
            showMessage("يرجى إدخال رابط صورة صحيح يبدأ بـ https://");
            return;
        }
    }

    saveButton.disabled = true;
    saveButton.textContent = "جارٍ الحفظ...";

    try {

        const userRef = doc(db, "users", currentUser.uid);

        await updateDoc(userRef, {
            name: name,
            photoURL: photoURL,
            bio: bio
        });

        await updateProfile(currentUser, {
            displayName: name,
            photoURL: photoURL || null
        });

        currentUserData.name = name;
        currentUserData.photoURL = photoURL;
        currentUserData.bio = bio;

        displayName.textContent = name;
        displayBio.textContent = bio || "لا توجد نبذة تعريفية حتى الآن.";

        setAvatar(photoURL, name);

        showMessage("تم تحديث الملف الشخصي بنجاح.", "success");

    } catch (error) {

        console.error("Profile Update Error:", error);

        showMessage(
            error.code === "permission-denied"
                ? "ليست لديك صلاحية لتعديل هذه البيانات."
                : "تعذر حفظ التعديلات. تحقق من الإنترنت وحاول مجدداً."
        );

    } finally {

        saveButton.disabled = false;
        saveButton.textContent = "حفظ التعديلات";

    }

});

// ==========================================
// LOGOUT
// ==========================================

logoutButton.addEventListener("click", async () => {

    const confirmed = confirm("هل تريد تسجيل الخروج من تواصل؟");

    if (!confirmed) return;

    logoutButton.disabled = true;
    logoutButton.textContent = "جارٍ تسجيل الخروج...";

    try {

        await signOut(auth);

        window.location.href = "login.html";

    } catch (error) {

        console.error("Logout Error:", error);

        showMessage("تعذر تسجيل الخروج.");

        logoutButton.disabled = false;
        logoutButton.textContent = "تسجيل الخروج";

    }

});
