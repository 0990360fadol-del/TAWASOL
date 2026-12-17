// ==========================================
// TAWASOL | Posts & Home System
// Version 1.0
// ==========================================

import { auth, db } from "./firebase.js";

import {
    onAuthStateChanged,
    signOut
} from "https://www.gstatic.com/firebasejs/13.2.0/firebase-auth.js";

import {
    collection,
    doc,
    getDoc,
    addDoc,
    deleteDoc,
    query,
    orderBy,
    limit,
    onSnapshot,
    serverTimestamp
} from "https://www.gstatic.com/firebasejs/13.2.0/firebase-firestore.js";

// ==========================================
// ELEMENTS
// ==========================================

const postForm = document.getElementById("postForm");
const postText = document.getElementById("postText");
const publishButton = document.getElementById("publishButton");

const postsFeed = document.getElementById("postsFeed");
const feedMessage = document.getElementById("feedMessage");

const composerAvatar = document.getElementById("composerAvatar");
const characterCount = document.getElementById("characterCount");

const bottomCreatePost = document.getElementById("bottomCreatePost");

// ==========================================
// GLOBAL STATE
// ==========================================

let currentUser = null;
let currentUserData = null;
let unsubscribePosts = null;

// ==========================================
// MESSAGES
// ==========================================

function showFeedMessage(message, type = "error") {
    if (!feedMessage) return;

    feedMessage.textContent = message;
    feedMessage.className = "feed-message " + type;
}

function clearFeedMessage() {
    if (!feedMessage) return;

    feedMessage.textContent = "";
    feedMessage.className = "feed-message";
}

// ==========================================
// AVATAR
// ==========================================

function getInitial(name) {
    return (name || "ت").trim().charAt(0).toUpperCase();
}

function createAvatar(photoURL, name) {
    const avatar = document.createElement("div");
    avatar.className = "post-avatar";

    if (photoURL) {
        const image = document.createElement("img");

        image.src = photoURL;
        image.alt = name || "صورة المستخدم";

        image.onerror = () => {
            avatar.replaceChildren(
                document.createTextNode(getInitial(name))
            );
        };

        avatar.appendChild(image);

    } else {
        avatar.textContent = getInitial(name);
    }

    return avatar;
}

function updateComposerAvatar(photoURL, name) {
    if (!composerAvatar) return;

    composerAvatar.replaceChildren();

    if (photoURL) {
        const image = document.createElement("img");

        image.src = photoURL;
        image.alt = "صورتي الشخصية";

        image.onerror = () => {
            composerAvatar.replaceChildren(
                document.createTextNode(getInitial(name))
            );
        };

        composerAvatar.appendChild(image);

    } else {
        composerAvatar.textContent = getInitial(name);
    }
}

// ==========================================
// DATE FORMAT
// ==========================================

function formatPostDate(timestamp) {
    if (!timestamp || typeof timestamp.toDate !== "function") {
        return "الآن";
    }

    try {
        return new Intl.DateTimeFormat("ar", {
            dateStyle: "medium",
            timeStyle: "short"
        }).format(timestamp.toDate());

    } catch (error) {
        return "الآن";
    }
}

// ==========================================
// CREATE POST CARD
// ==========================================

function createPostCard(postId, data) {
    const article = document.createElement("article");
    article.className = "post";

    // Header
    const header = document.createElement("div");
    header.className = "post-header";

    const avatar = createAvatar(
        data.photoURL || "",
        data.name || "مستخدم تواصل"
    );

    const userInfo = document.createElement("div");
    userInfo.className = "post-user";

    const name = document.createElement("h4");
    name.textContent = data.name || "مستخدم تواصل";

    const time = document.createElement("span");
    time.className = "post-time";
    time.textContent = formatPostDate(data.createdAt);

    userInfo.append(name, time);

    header.append(avatar, userInfo);

    article.appendChild(header);

    // Content
    const content = document.createElement("div");
    content.className = "post-content";
    content.textContent = data.text || "";

    article.appendChild(content);

    // Owner actions
    if (currentUser && data.uid === currentUser.uid) {
        const ownerActions = document.createElement("div");
        ownerActions.className = "post-owner-actions";

        const deleteButton = document.createElement("button");
        deleteButton.className = "delete-post-button";
        deleteButton.type = "button";
        deleteButton.textContent = "🗑 حذف المنشور";

        deleteButton.addEventListener("click", async () => {
            const confirmed = confirm(
                "هل أنت متأكد من حذف هذا المنشور؟"
            );

            if (!confirmed) return;

            deleteButton.disabled = true;
            deleteButton.textContent = "جارٍ الحذف...";

            try {
                await deleteDoc(doc(db, "posts", postId));

                showFeedMessage(
                    "تم حذف المنشور بنجاح.",
                    "success"
                );

            } catch (error) {
                console.error("Delete Post Error:", error);

                showFeedMessage(
                    "تعذر حذف المنشور. حاول مرة أخرى."
                );

                deleteButton.disabled = false;
                deleteButton.textContent = "🗑 حذف المنشور";
            }
        });

        ownerActions.appendChild(deleteButton);
        article.appendChild(ownerActions);
    }

    return article;
}

// ==========================================
// RENDER POSTS
// ==========================================

function renderPosts(snapshot) {
    if (!postsFeed) return;

    postsFeed.replaceChildren();

    if (snapshot.empty) {
        const empty = document.createElement("div");

        empty.className = "feed-empty";
        empty.textContent =
            "🌍 لا توجد منشورات حتى الآن. كن أول من يشارك فكرة مع العالم!";

        postsFeed.appendChild(empty);
        return;
    }

    snapshot.forEach((postDocument) => {
        const postCard = createPostCard(
            postDocument.id,
            postDocument.data()
        );

        postsFeed.appendChild(postCard);
    });
}

// ==========================================
// LIVE POSTS
// ==========================================

function listenToPosts() {
    if (unsubscribePosts) {
        unsubscribePosts();
        unsubscribePosts = null;
    }

    const postsQuery = query(
        collection(db, "posts"),
        orderBy("createdAt", "desc"),
        limit(30)
    );

    unsubscribePosts = onSnapshot(
        postsQuery,

        (snapshot) => {
            renderPosts(snapshot);
        },

        (error) => {
            console.error("Posts Loading Error:", error);

            postsFeed.textContent =
                error.code === "permission-denied"
                    ? "ليس لديك إذن لعرض المنشورات."
                    : "تعذر تحميل المنشورات. تحقق من اتصال الإنترنت.";
        }
    );
}

// ==========================================
// LOAD CURRENT USER
// ==========================================

async function loadCurrentUser(user) {
    try {
        currentUser = user;

        const userRef = doc(db, "users", user.uid);
        const userSnapshot = await getDoc(userRef);

        if (!userSnapshot.exists()) {
            await signOut(auth);
            window.location.href = "pages/login.html";
            return;
        }

        currentUserData = userSnapshot.data();

        if (currentUserData.status !== "active") {
            await signOut(auth);
            window.location.href = "pages/login.html";
            return;
        }

        const name =
            currentUserData.name ||
            user.displayName ||
            "مستخدم تواصل";

        const photoURL =
            currentUserData.photoURL || "";

        updateComposerAvatar(photoURL, name);

        listenToPosts();

    } catch (error) {
        console.error("User Loading Error:", error);

        postsFeed.textContent =
            "تعذر تحميل بيانات حسابك. يرجى تحديث الصفحة.";
    }
}

// ==========================================
// AUTHENTICATION
// ==========================================

onAuthStateChanged(auth, async (user) => {

    if (!user) {
        if (unsubscribePosts) {
            unsubscribePosts();
            unsubscribePosts = null;
        }

        window.location.href = "pages/login.html";
        return;
    }

    await loadCurrentUser(user);

});

// ==========================================
// CHARACTER COUNTER
// ==========================================

if (postText && characterCount) {

    postText.addEventListener("input", () => {
        characterCount.textContent =
            postText.value.length + " / 2000";
    });

}

// ==========================================
// PUBLISH POST
// ==========================================

if (postForm) {

    postForm.addEventListener("submit", async (event) => {

        event.preventDefault();
        clearFeedMessage();

        if (!currentUser || !currentUserData) {
            showFeedMessage(
                "يرجى الانتظار حتى تحميل بيانات حسابك."
            );
            return;
        }

        const text = postText.value.trim();

        if (!text) {
            showFeedMessage("اكتب شيئاً قبل نشر المنشور.");
            return;
        }

        if (text.length > 2000) {
            showFeedMessage(
                "المنشور يجب ألا يتجاوز 2000 حرف."
            );
            return;
        }

        const name =
            currentUserData.name ||
            currentUser.displayName ||
            "مستخدم تواصل";

        const username =
            currentUserData.username || "";

        const photoURL =
            currentUserData.photoURL || "";

        publishButton.disabled = true;
        publishButton.textContent = "جارٍ النشر...";

        try {

            await addDoc(collection(db, "posts"), {

                uid: currentUser.uid,
                name: name,
                username: username,
                photoURL: photoURL,
                text: text,
                createdAt: serverTimestamp()

            });

            postText.value = "";

            if (characterCount) {
                characterCount.textContent = "0 / 2000";
            }

            showFeedMessage(
                "تم نشر منشورك بنجاح! 🌍",
                "success"
            );

        } catch (error) {

            console.error("Publish Post Error:", error);

            if (error.code === "permission-denied") {
                showFeedMessage(
                    "تم رفض النشر. تحقق من نشر قواعد Firestore الجديدة."
                );
            } else {
                showFeedMessage(
                    "تعذر نشر المنشور. تحقق من الإنترنت وحاول مجدداً."
                );
            }

        } finally {

            publishButton.disabled = false;
            publishButton.textContent = "نشر المنشور";

        }

    });

}

// ==========================================
// BOTTOM CREATE BUTTON
// ==========================================

if (bottomCreatePost && postText) {

    bottomCreatePost.addEventListener("click", () => {

        setTimeout(() => {
            postText.focus();
        }, 100);

    });

} 
