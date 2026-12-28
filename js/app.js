// ==========================================
// TAWASOL | Posts, Likes & Comments
// Version 2.1
// ==========================================

import { auth, db } from "./firebase.js";
import {
    createNotification,
    subscribeUnreadNotificationsCount
} from "./notifications.js";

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
    setDoc,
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
const navNotificationsBadge = document.getElementById("navNotificationsBadge");

// ==========================================
// GLOBAL STATE
// ==========================================

let currentUser = null;
let currentUserData = null;
let unsubscribePosts = null;
let unsubscribeBadge = null;

let postListeners = new Map();

// ==========================================
// STYLES
// ==========================================

function addInteractionStyles() {
    if (document.getElementById("tawasolInteractionStyles")) {
        return;
    }

    const style = document.createElement("style");
    style.id = "tawasolInteractionStyles";

    style.textContent = `
        .post-interactions {
            display: flex;
            align-items: center;
            gap: 12px;
            padding: 12px 0;
            margin-top: 10px;
            border-top: 1px solid #e8edf3;
            border-bottom: 1px solid #e8edf3;
        }

        .post-action-button {
            border: none;
            background: transparent;
            color: #536174;
            font-size: 14px;
            font-weight: 600;
            cursor: pointer;
            padding: 8px 12px;
            border-radius: 8px;
            transition: .2s;
        }

        .post-action-button:hover {
            background: #f0f4fa;
        }

        .post-action-button.liked {
            color: #1769e0;
        }

        .post-comments {
            margin-top: 12px;
        }

        .comments-list {
            display: flex;
            flex-direction: column;
            gap: 10px;
            margin-bottom: 12px;
        }

        .comment-item {
            display: flex;
            align-items: flex-start;
            gap: 8px;
        }

        .comment-avatar {
            width: 34px;
            height: 34px;
            min-width: 34px;
            border-radius: 50%;
            background: #e5efff;
            color: #1769e0;
            display: flex;
            align-items: center;
            justify-content: center;
            overflow: hidden;
            font-weight: bold;
        }

        .comment-avatar img {
            width: 100%;
            height: 100%;
            object-fit: cover;
        }

        .comment-bubble {
            background: #f0f2f5;
            border-radius: 14px;
            padding: 9px 12px;
            flex: 1;
            min-width: 0;
        }

        .comment-name {
            font-weight: bold;
            font-size: 13px;
            margin-bottom: 4px;
            color: #172b4d;
        }

        .comment-text {
            font-size: 14px;
            color: #28364a;
            white-space: pre-wrap;
            overflow-wrap: anywhere;
        }

        .comment-delete {
            border: none;
            background: transparent;
            color: #d93025;
            cursor: pointer;
            font-size: 12px;
            margin-top: 5px;
        }

        .comment-form {
            display: flex;
            gap: 8px;
            align-items: center;
        }

        .comment-input {
            flex: 1;
            min-width: 0;
            border: 1px solid #dce3ec;
            border-radius: 20px;
            padding: 10px 14px;
            font-family: inherit;
            outline: none;
        }

        .comment-input:focus {
            border-color: #1769e0;
        }

        .comment-submit {
            border: none;
            background: #1769e0;
            color: white;
            border-radius: 20px;
            padding: 10px 15px;
            cursor: pointer;
            font-family: inherit;
        }

        .comment-submit:disabled {
            opacity: .5;
            cursor: not-allowed;
        }

        .comment-empty {
            color: #8290a3;
            font-size: 13px;
            padding: 8px;
        }

        .post-stats {
            font-size: 13px;
            color: #68778c;
            padding: 8px 0;
        }

        .post-avatar img {
            width: 100%;
            height: 100%;
            object-fit: cover;
            border-radius: 50%;
        }
    `;

    document.head.appendChild(style);
}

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
// CLEANUP POST LISTENERS
// ==========================================

function cleanupPostListeners() {
    postListeners.forEach((unsubscribe) => {
        if (typeof unsubscribe === "function") {
            unsubscribe();
        }
    });

    postListeners.clear();
}

function getActorName() {
    return (
        currentUserData?.name ||
        currentUser?.displayName ||
        "مستخدم تواصل"
    );
}

// ==========================================
// LIKE SYSTEM
// ==========================================

function setupLikes(postId, data, statsElement, likeButton) {
    const likesRef = collection(
        db,
        "posts",
        postId,
        "likes"
    );

    const myLikeRef = doc(
        db,
        "posts",
        postId,
        "likes",
        currentUser.uid
    );

    let totalLikes = 0;
    let hasLiked = false;

    const unsubscribeCount = onSnapshot(
        likesRef,
        (snapshot) => {
            totalLikes = snapshot.size;
            statsElement.textContent = "❤️ " + totalLikes + " إعجاب";
            updateButton();
        },
        (error) => {
            console.error("Likes Count Error:", error);
        }
    );

    const unsubscribeMyLike = onSnapshot(
        myLikeRef,
        (snapshot) => {
            hasLiked = snapshot.exists();
            updateButton();
        },
        (error) => {
            console.error("My Like Error:", error);
        }
    );

    function updateButton() {
        likeButton.classList.toggle("liked", hasLiked);
        likeButton.textContent = hasLiked ? "❤️ أعجبني" : "🤍 إعجاب";
        likeButton.setAttribute(
            "aria-pressed",
            hasLiked ? "true" : "false"
        );
    }

    likeButton.addEventListener("click", async () => {
        likeButton.disabled = true;

        try {
            if (hasLiked) {
                await deleteDoc(myLikeRef);
            } else {
                await setDoc(myLikeRef, {
                    uid: currentUser.uid,
                    createdAt: serverTimestamp()
                });

                if (data.uid && data.uid !== currentUser.uid) {
                    const actorName = getActorName();
                    try {
                        await createNotification({
                            recipientId: data.uid,
                            senderId: currentUser.uid,
                            senderName: actorName,
                            type: "like",
                            text: `${actorName} أبدى إعجابه بمنشورك`,
                            link: "../index.html",
                            entityId: postId
                        });
                    } catch (notifError) {
                        console.warn("Like notification failed:", notifError);
                    }
                }
            }
        } catch (error) {
            console.error("Like Error:", error);
            showFeedMessage("تعذر تحديث الإعجاب. حاول مرة أخرى.");
        } finally {
            likeButton.disabled = false;
        }
    });

    return () => {
        unsubscribeCount();
        unsubscribeMyLike();
    };
}

// ==========================================
// COMMENT ITEM
// ==========================================

function createCommentItem(commentId, data, postId, postOwnerUid) {
    const item = document.createElement("div");
    item.className = "comment-item";

    const avatar = document.createElement("div");
    avatar.className = "comment-avatar";

    if (data.photoURL) {
        const image = document.createElement("img");
        image.src = data.photoURL;
        image.alt = data.name || "المستخدم";

        image.onerror = () => {
            avatar.textContent = getInitial(data.name);
        };

        avatar.appendChild(image);
    } else {
        avatar.textContent = getInitial(data.name);
    }

    const bubble = document.createElement("div");
    bubble.className = "comment-bubble";

    const name = document.createElement("div");
    name.className = "comment-name";
    name.textContent = data.name || "مستخدم تواصل";

    const text = document.createElement("div");
    text.className = "comment-text";
    text.textContent = data.text || "";

    bubble.append(name, text);
    item.append(avatar, bubble);

    const canDelete =
        currentUser.uid === data.uid ||
        currentUser.uid === postOwnerUid;

    if (canDelete) {
        const deleteButton = document.createElement("button");
        deleteButton.type = "button";
        deleteButton.className = "comment-delete";
        deleteButton.textContent = "حذف";

        deleteButton.addEventListener("click", async () => {
            if (!confirm("هل تريد حذف هذا التعليق؟")) {
                return;
            }

            deleteButton.disabled = true;

            try {
                await deleteDoc(
                    doc(
                        db,
                        "posts",
                        postId,
                        "comments",
                        commentId
                    )
                );
            } catch (error) {
                console.error("Delete Comment Error:", error);
                showFeedMessage("تعذر حذف التعليق.");
                deleteButton.disabled = false;
            }
        });

        bubble.appendChild(deleteButton);
    }

    return item;
}

// ==========================================
// COMMENT SYSTEM
// ==========================================

function setupComments(postId, postData, commentsList, commentForm) {
    const commentsRef = collection(
        db,
        "posts",
        postId,
        "comments"
    );

    const commentsQuery = query(
        commentsRef,
        orderBy("createdAt", "asc"),
        limit(50)
    );

    const unsubscribeComments = onSnapshot(
        commentsQuery,
        (snapshot) => {
            commentsList.replaceChildren();

            if (snapshot.empty) {
                const empty = document.createElement("div");
                empty.className = "comment-empty";
                empty.textContent = "لا توجد تعليقات بعد.";
                commentsList.appendChild(empty);
                return;
            }

            snapshot.forEach((commentDocument) => {
                const item = createCommentItem(
                    commentDocument.id,
                    commentDocument.data(),
                    postId,
                    postData.uid
                );

                commentsList.appendChild(item);
            });
        },
        (error) => {
            console.error("Comments Loading Error:", error);
            commentsList.textContent = "تعذر تحميل التعليقات.";
        }
    );

    commentForm.addEventListener("submit", async (event) => {
        event.preventDefault();

        const input = commentForm.querySelector(".comment-input");
        const button = commentForm.querySelector(".comment-submit");

        const text = input.value.trim();

        if (!text) return;

        if (text.length > 1000) {
            showFeedMessage("التعليق يجب ألا يتجاوز 1000 حرف.");
            return;
        }

        button.disabled = true;
        button.textContent = "جارٍ الإرسال...";

        try {
            const actorName = getActorName();

            await addDoc(commentsRef, {
                uid: currentUser.uid,
                name: actorName,
                username: currentUserData.username || "",
                photoURL: currentUserData.photoURL || "",
                text: text,
                createdAt: serverTimestamp()
            });

            if (postData.uid && postData.uid !== currentUser.uid) {
                const snippet = text.length > 60 ? text.slice(0, 60) + "..." : text;
                try {
                    await createNotification({
                        recipientId: postData.uid,
                        senderId: currentUser.uid,
                        senderName: actorName,
                        type: "comment",
                        text: `${actorName} علّق على منشورك: "${snippet}"`,
                        link: "../index.html",
                        entityId: postId
                    });
                } catch (notifError) {
                    console.warn("Comment notification failed:", notifError);
                }
            }

            input.value = "";
        } catch (error) {
            console.error("Add Comment Error:", error);
            showFeedMessage(
                error.code === "permission-denied"
                    ? "تم رفض إضافة التعليق. تحقق من قواعد Firestore."
                    : "تعذر إضافة التعليق. حاول مرة أخرى."
            );
        } finally {
            button.disabled = false;
            button.textContent = "إرسال";
        }
    });

    return unsubscribeComments;
}

// ==========================================
// CREATE POST CARD
// ==========================================

function createPostCard(postId, data) {
    const article = document.createElement("article");
    article.className = "post";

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

    const content = document.createElement("div");
    content.className = "post-content";
    content.textContent = data.text || "";
    article.appendChild(content);

    const stats = document.createElement("div");
    stats.className = "post-stats";
    stats.textContent = "❤️ 0 إعجاب";
    article.appendChild(stats);

    const interactions = document.createElement("div");
    interactions.className = "post-interactions";

    const likeButton = document.createElement("button");
    likeButton.type = "button";
    likeButton.className = "post-action-button";
    likeButton.textContent = "🤍 إعجاب";

    const commentToggle = document.createElement("button");
    commentToggle.type = "button";
    commentToggle.className = "post-action-button";
    commentToggle.textContent = "💬 التعليقات";

    interactions.append(likeButton, commentToggle);
    article.appendChild(interactions);

    const commentsSection = document.createElement("div");
    commentsSection.className = "post-comments";
    commentsSection.hidden = true;

    const commentsList = document.createElement("div");
    commentsList.className = "comments-list";

    const commentForm = document.createElement("form");
    commentForm.className = "comment-form";

    const commentInput = document.createElement("input");
    commentInput.type = "text";
    commentInput.className = "comment-input";
    commentInput.placeholder = "اكتب تعليقاً...";
    commentInput.maxLength = 1000;
    commentInput.autocomplete = "off";

    const commentSubmit = document.createElement("button");
    commentSubmit.type = "submit";
    commentSubmit.className = "comment-submit";
    commentSubmit.textContent = "إرسال";

    commentForm.append(commentInput, commentSubmit);
    commentsSection.append(commentsList, commentForm);
    article.appendChild(commentsSection);

    commentToggle.addEventListener("click", () => {
        commentsSection.hidden = !commentsSection.hidden;
        if (!commentsSection.hidden) {
            commentInput.focus();
        }
    });

    if (currentUser && data.uid === currentUser.uid) {
        const ownerActions = document.createElement("div");
        ownerActions.className = "post-owner-actions";

        const deleteButton = document.createElement("button");
        deleteButton.className = "delete-post-button";
        deleteButton.type = "button";
        deleteButton.textContent = "🗑 حذف المنشور";

        deleteButton.addEventListener("click", async () => {
            const confirmed = confirm("هل أنت متأكد من حذف هذا المنشور؟");
            if (!confirmed) return;

            deleteButton.disabled = true;
            deleteButton.textContent = "جارٍ الحذف...";

            try {
                await deleteDoc(doc(db, "posts", postId));
                showFeedMessage("تم حذف المنشور بنجاح.", "success");
            } catch (error) {
                console.error("Delete Post Error:", error);
                showFeedMessage("تعذر حذف المنشور. حاول مرة أخرى.");
                deleteButton.disabled = false;
                deleteButton.textContent = "🗑 حذف المنشور";
            }
        });

        ownerActions.appendChild(deleteButton);
        article.appendChild(ownerActions);
    }

    const unsubscribeLikes = setupLikes(postId, data, stats, likeButton);
    const unsubscribeComments = setupComments(postId, data, commentsList, commentForm);

    postListeners.set(postId, () => {
        unsubscribeLikes();
        unsubscribeComments();
    });

    return article;
}

// ==========================================
// RENDER POSTS
// ==========================================

function renderPosts(snapshot) {
    if (!postsFeed) return;

    cleanupPostListeners();
    postsFeed.replaceChildren();

    if (snapshot.empty) {
        const empty = document.createElement("div");
        empty.className = "feed-empty";
        empty.textContent = "🌍 لا توجد منشورات حتى الآن. كن أول من يشارك فكرة مع العالم!";
        postsFeed.appendChild(empty);
        return;
    }

    snapshot.forEach((postDocument) => {
        const postCard = createPostCard(postDocument.id, postDocument.data());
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

    cleanupPostListeners();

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

        const name = getActorName();
        const photoURL = currentUserData.photoURL || "";

        updateComposerAvatar(photoURL, name);

        if (unsubscribeBadge) {
            unsubscribeBadge();
            unsubscribeBadge = null;
        }

        if (navNotificationsBadge) {
            unsubscribeBadge = subscribeUnreadNotificationsCount(user.uid, (count) => {
                navNotificationsBadge.textContent = count > 99 ? "99+" : String(count);
                navNotificationsBadge.hidden = count === 0;
            });
        }

        listenToPosts();
    } catch (error) {
        console.error("User Loading Error:", error);
        if (postsFeed) {
            postsFeed.textContent = "تعذر تحميل بيانات حسابك. يرجى تحديث الصفحة.";
        }
    }
}

// ==========================================
// AUTHENTICATION
// ==========================================

addInteractionStyles();

onAuthStateChanged(auth, async (user) => {
    if (!user) {
        if (unsubscribePosts) {
            unsubscribePosts();
            unsubscribePosts = null;
        }
        if (unsubscribeBadge) {
            unsubscribeBadge();
            unsubscribeBadge = null;
        }
        cleanupPostListeners();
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
        characterCount.textContent = postText.value.length + " / 2000";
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
            showFeedMessage("يرجى الانتظار حتى تحميل بيانات حسابك.");
            return;
        }

        const text = postText.value.trim();

        if (!text) {
            showFeedMessage("اكتب شيئاً قبل نشر المنشور.");
            return;
        }

        if (text.length > 2000) {
            showFeedMessage("المنشور يجب ألا يتجاوز 2000 حرف.");
            return;
        }

        const name = getActorName();
        const username = currentUserData.username || "";
        const photoURL = currentUserData.photoURL || "";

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

            showFeedMessage("تم نشر منشورك بنجاح! 🌍", "success");
        } catch (error) {
            console.error("Publish Post Error:", error);
            showFeedMessage(
                error.code === "permission-denied"
                    ? "تم رفض النشر. تحقق من قواعد Firestore."
                    : "تعذر نشر المنشور. تحقق من الإنترنت وحاول مجدداً."
            );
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
 
