// ==========================================
// TAWASOL | Public User Profile
// Version 1.1
// ==========================================

import { auth, db } from "./firebase.js";

import {
    onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/13.2.0/firebase-auth.js";

import {
    doc,
    getDoc,
    collection,
    query,
    where,
    getDocs
} from "https://www.gstatic.com/firebasejs/13.2.0/firebase-firestore.js";

// ELEMENTS
const loading = document.getElementById("profileLoading");
const errorBox = document.getElementById("profileError");
const profileContent = document.getElementById("publicProfileContent");

const avatar = document.getElementById("publicAvatar");
const nameElement = document.getElementById("publicName");
const usernameElement = document.getElementById("publicUsername");
const bioElement = document.getElementById("publicBio");
const postsContainer = document.getElementById("publicPosts");

// STATE
let loaded = false;

// HELPERS
function getInitial(name) {
    return (name || "ت").trim().charAt(0).toUpperCase();
}

function showError(message) {
    loading.hidden = true;
    profileContent.hidden = true;
    errorBox.hidden = false;
    errorBox.textContent = message;
}

function formatDate(timestamp) {
    if (!timestamp || typeof timestamp.toDate !== "function") {
        return "منشور حديث";
    }

    return timestamp.toDate().toLocaleString("ar", {
        dateStyle: "medium",
        timeStyle: "short"
    });
}

function getTimestampValue(timestamp) {
    if (timestamp && typeof timestamp.toMillis === "function") {
        return timestamp.toMillis();
    }

    if (timestamp && typeof timestamp.toDate === "function") {
        return timestamp.toDate().getTime();
    }

    return 0;
}

function setAvatar(photoURL, name) {
    avatar.replaceChildren();

    if (!photoURL) {
        avatar.textContent = getInitial(name);
        return;
    }

    const image = document.createElement("img");
    image.src = photoURL;
    image.alt = name || "صورة المستخدم";

    image.onerror = () => {
        avatar.replaceChildren();
        avatar.textContent = getInitial(name);
    };

    avatar.appendChild(image);
}

// LOAD USER PROFILE
async function loadPublicProfile(uid) {
    try {
        const userRef = doc(db, "users", uid);
        const userSnapshot = await getDoc(userRef);

        if (!userSnapshot.exists()) {
            showError("هذا المستخدم غير موجود.");
            return;
        }

        const userData = userSnapshot.data();

        if (userData.status !== "active") {
            showError("هذا الحساب غير متاح حالياً.");
            return;
        }

        const name = userData.name || "مستخدم تواصل";

        nameElement.textContent = name;

        usernameElement.textContent = userData.username
            ? "@" + userData.username
            : "";

        bioElement.textContent =
            userData.bio || "لا توجد نبذة تعريفية حتى الآن.";

        setAvatar(userData.photoURL || "", name);

        loading.hidden = true;
        errorBox.hidden = true;
        profileContent.hidden = false;

        await loadPublicPosts(uid);

    } catch (error) {
        console.error("Public Profile Error:", error);

        showError(
            error.code === "permission-denied"
                ? "ليس لديك إذن لعرض هذا الملف الشخصي."
                : "تعذر تحميل الملف الشخصي. تحقق من اتصال الإنترنت."
        );
    }
}

// LOAD USER POSTS
async function loadPublicPosts(uid) {
    postsContainer.replaceChildren();

    try {
        // استعلام بسيط لا يحتاج إلى فهرس مركب
        const postsQuery = query(
            collection(db, "posts"),
            where("uid", "==", uid)
        );

        const snapshot = await getDocs(postsQuery);

        if (snapshot.empty) {
            showPostsMessage("لا توجد منشورات لهذا المستخدم حتى الآن.");
            return;
        }

        // تحويل المنشورات إلى مصفوفة
        const posts = snapshot.docs.map((postDocument) => ({
            id: postDocument.id,
            ...postDocument.data()
        }));

        // ترتيب المنشورات من الأحدث إلى الأقدم
        posts.sort((a, b) => {
            return getTimestampValue(b.createdAt) -
                   getTimestampValue(a.createdAt);
        });

        // عرض آخر 30 منشوراً
        const latestPosts = posts.slice(0, 30);

        latestPosts.forEach((post) => {
            const card = document.createElement("article");
            card.className = "public-post";

            const date = document.createElement("div");
            date.className = "public-post-time";
            date.textContent = formatDate(post.createdAt);

            const text = document.createElement("div");
            text.className = "public-post-text";
            text.textContent = post.text || "";

            card.append(date, text);
            postsContainer.appendChild(card);
        });

    } catch (error) {
        console.error("Public Posts Error:", error);
        console.error("Error Code:", error.code);
        console.error("Error Message:", error.message);

        showPostsMessage(
            error.code === "permission-denied"
                ? "لا يمكن عرض المنشورات بسبب صلاحيات القراءة."
                : "تعذر تحميل المنشورات. راجع وحدة التحكم لمعرفة تفاصيل الخطأ."
        );
    }
}

// POSTS MESSAGE
function showPostsMessage(message) {
    postsContainer.replaceChildren();

    const box = document.createElement("div");
    box.className = "page-message";
    box.textContent = message;

    postsContainer.appendChild(box);
}

// AUTHENTICATION
onAuthStateChanged(auth, (user) => {
    if (!user) {
        window.location.href = "login.html";
        return;
    }

    if (loaded) return;
    loaded = true;

    const params = new URLSearchParams(window.location.search);
    const targetUid = params.get("uid");

    if (!targetUid || targetUid.length > 128) {
        showError("رابط الملف الشخصي غير صحيح.");
        return;
    }

    loadPublicProfile(targetUid);
});
