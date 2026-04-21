const firebaseConfig = {
  apiKey: "AIzaSyDn6GC7CY6gDGLUomZkxQ5wh075-q6IZ4Q",
  authDomain: "random-video-85be9.firebaseapp.com",
  projectId: "random-video-85be9",
  storageBucket: "random-video-85be9.firebasestorage.app",
  messagingSenderId: "336755005353",
  appId: "1:336755005353:web:c6754ce00a26844cb196b8"
};

firebase.initializeApp(firebaseConfig);

const db = firebase.firestore();

console.log("🔥 OMEGLE READY");

const queueRef = db.collection("queue");

let localStream;
let peerConnection;
let currentRoomId = null;

let myId = "user_" + Math.random().toString(36).substr(2, 9);

/* =========================
   START BUTTON
========================= */
document.getElementById("startBtn").onclick = async () => {

  document.getElementById("status").innerText = "Searching partner...";

  localStream = await navigator.mediaDevices.getUserMedia({
    video: true,
    audio: true
  });

  document.getElementById("localVideo").srcObject = localStream;

  // masuk queue
  queueRef.doc(myId).set({
    id: myId,
    time: Date.now()
  });

  findMatch();
};

/* =========================
   STOP BUTTON
========================= */
document.getElementById("stopBtn").onclick = () => {

  if (localStream) {
    localStream.getTracks().forEach(t => t.stop());
  }

  document.getElementById("localVideo").srcObject = null;
  document.getElementById("remoteVideo").srcObject = null;

  document.getElementById("status").innerText = "Stopped";

  if (peerConnection) {
    peerConnection.close();
  }

  if (currentRoomId) {
    db.collection("rooms").doc(currentRoomId).delete();
  }
};

/* =========================
   MATCH SYSTEM
========================= */
let unsubscribeMatch = null;

function findMatch() {

  // stop listener lama
  if (unsubscribeMatch) unsubscribeMatch();

  unsubscribeMatch = queueRef.orderBy("time")
    .onSnapshot(async snap => {

      let users = [];
      snap.forEach(doc => users.push(doc.data()));

      if (users.length < 2) return;

      const user1 = users[0];
      const user2 = users[1];

      if (user1.id === myId || user2.id === myId) {

        // STOP LISTENER setelah match
        unsubscribeMatch();

        const roomId = "room_" + Date.now();
        currentRoomId = roomId;

        await db.collection("rooms").doc(roomId).set({
          users: [user1.id, user2.id],
          created: Date.now()
        });

        queueRef.doc(user1.id).delete();
        queueRef.doc(user2.id).delete();

        document.getElementById("status").innerText =
          "Matched: " + roomId;

        console.log("🔥 MATCHED", roomId);

        startWebRTC(user1.id, user2.id, roomId);
      }
    });
}
/* =========================
   WEBRTC CORE
========================= */
const servers = {
  iceServers: [
    { urls: "stun:stun.l.google.com:19302" }
  ]
};

function createPeer() {

  peerConnection = new RTCPeerConnection(servers);

  // local video
  localStream.getTracks().forEach(track => {
    peerConnection.addTrack(track, localStream);
  });

  // remote video
  peerConnection.ontrack = (event) => {
    document.getElementById("remoteVideo").srcObject = event.streams[0];
  };

  // ICE candidate
  peerConnection.onicecandidate = (event) => {
    if (event.candidate && currentRoomId) {
      db.collection("rooms")
        .doc(currentRoomId)
        .collection("candidates")
        .add(event.candidate.toJSON());
    }
  };
}

/* =========================
   START WEBRTC FLOW
========================= */
async function startWebRTC(user1, user2, roomId) {

  currentRoomId = roomId;

  createPeer();

  const isCaller = myId === user1;

  if (isCaller) {
    console.log("📞 Caller");

    const offer = await peerConnection.createOffer();
    await peerConnection.setLocalDescription(offer);

    await db.collection("rooms").doc(roomId).update({
      offer: JSON.stringify(offer)
    });

    listenAnswer(roomId);

  } else {
    console.log("📲 Callee");
    listenOffer(roomId);
  }

  listenCandidates(roomId);
}

/* =========================
   OFFER LISTENER
========================= */
function listenOffer(roomId) {

  db.collection("rooms").doc(roomId)
    .onSnapshot(async doc => {

      const data = doc.data();
      if (!data || !data.offer) return;

      if (!peerConnection) createPeer();

      await peerConnection.setRemoteDescription(
        new RTCSessionDescription(JSON.parse(data.offer))
      );

      const answer = await peerConnection.createAnswer();
      await peerConnection.setLocalDescription(answer);

      await db.collection("rooms").doc(roomId).update({
        answer: JSON.stringify(answer)
      });
    });
}

/* =========================
   ANSWER LISTENER
========================= */
function listenAnswer(roomId) {

  db.collection("rooms").doc(roomId)
    .onSnapshot(async doc => {

      const data = doc.data();
      if (!data || !data.answer) return;

      if (!peerConnection.currentRemoteDescription) {
        await peerConnection.setRemoteDescription(
          new RTCSessionDescription(JSON.parse(data.answer))
        );
      }
    });
}

/* =========================
   ICE CANDIDATES
========================= */
function listenCandidates(roomId) {

  db.collection("rooms")
    .doc(roomId)
    .collection("candidates")
    .onSnapshot(snapshot => {

      snapshot.docChanges().forEach(async change => {

        if (change.type === "added") {

          const candidate = new RTCIceCandidate(change.doc.data());

          await peerConnection.addIceCandidate(candidate);
        }
      });
    });
}

/* =========================
   NEXT BUTTON (SKIP USER)
========================= */
document.getElementById("nextBtn").onclick = async () => {

  document.getElementById("status").innerText = "Skipping...";

  // 1. stop peer connection
  if (peerConnection) {
    peerConnection.close();
    peerConnection = null;
  }

  // 2. clear remote video
  document.getElementById("remoteVideo").srcObject = null;

  // 3. hapus room lama
  if (currentRoomId) {
    try {
      await db.collection("rooms").doc(currentRoomId).delete();
    } catch (e) {
      console.log("room already deleted");
    }
  }

  currentRoomId = null;

  // 4. masuk queue lagi
  await queueRef.doc(myId).set({
    id: myId,
    time: Date.now()
  });

  document.getElementById("status").innerText = "Searching new partner...";

  // 5. cari match lagi
  findMatch();
};