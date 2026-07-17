let roomCode = null;
let isHost = false;
let myPseudo = "Joueur anonyme";
let currentTheme = null;
let maxPhotos = 6;
let photoCount = 0;
let myPhotos = [];
let hasVoted = false;

// 1. CRÉER UNE PARTIE
function createRoom() {
    const input = document.getElementById('player-pseudo').value.trim();
    if (!input) {
        alert("⚠️ Mets un pseudo d'abord !");
        return;
    }
    myPseudo = input;
    isHost = true;
    roomCode = Math.floor(1000 + Math.random() * 9000).toString();
    
    maxPhotos = parseInt(document.getElementById('grid-size').value);
    const timerValue = document.getElementById('game-timer').value;

    db.collection("rooms").doc(roomCode).set({
        status: "lobby",
        host: myPseudo,
        maxPhotos: maxPhotos,
        timer: timerValue,
        theme: null,
        createdAt: firebase.firestore.FieldValue.serverTimestamp()
    }).then(() => {
        joinRoomData();
    });
}

// 2. REJOINDRE UNE PARTIE
function joinRoom() {
    const input = document.getElementById('player-pseudo').value.trim();
    const codeInput = document.getElementById('join-code').value.trim();
    if (!input || !codeInput) {
        alert("⚠️ Remplis ton pseudo et le code à 4 chiffres !");
        return;
    }
    myPseudo = input;
    roomCode = codeInput;
    isHost = false;

    db.collection("rooms").doc(roomCode).get().then((doc) => {
        if (doc.exists) {
            maxPhotos = doc.data().maxPhotos;
            joinRoomData();
        } else {
            alert("❌ Cette partie n'existe pas ! Vérifie le code.");
        }
    });
}

// 3. REJOINDRE LA BASE DE DONNÉES DE LA ROOM
function joinRoomData() {
    db.collection("rooms").doc(roomCode).collection("players").doc(myPseudo).set({
        name: myPseudo,
        votes: 0,
        photos: [],
        ready: true
    }).then(() => {
        nextStep('step-lobby');
        document.getElementById('room-id-display').innerText = "Code de la partie : " + roomCode;
        
        if (!isHost) {
            document.getElementById('host-controls').style.display = 'none';
        }
        listenToRoom();
    });
}

// 4. ÉCOUTER LES CHANGEMENTS EN TEMPS RÉEL
function listenToRoom() {
    db.collection("rooms").doc(roomCode).onSnapshot((doc) => {
        if (!doc.exists) return;
        const data = doc.data();
        
        // Changement d'étape automatique pour les invités
        if (data.status === "wheel" && document.getElementById('step-lobby').style.display !== 'none') {
            nextStep('step-wheel');
            if (!isHost) document.getElementById('spin-btn').style.display = 'none';
        }
        
        if (data.theme && !currentTheme) {
            currentTheme = data.theme;
            chosenTheme = data.theme;
            document.getElementById('result').innerHTML = `<div>🎉 ${data.theme.title}</div><div style="font-size:15px; font-weight:normal; margin-top:5px; color:#555;">${data.theme.desc}</div>`;
            document.getElementById('result').style.display = 'block';
            document.getElementById('go-grid-btn').style.display = 'inline-block';
        }

        if (data.status === "game" && document.getElementById('step-wheel').style.display !== 'none') {
            nextStep('step-game');
        }

        if (data.status === "vote" && document.getElementById('step-game').style.display !== 'none') {
            nextStep('step-vote');
        }

        if (data.status === "podium" && document.getElementById('step-vote').style.display !== 'none') {
            displayFinalPodium();
        }
    });
}

// 5. LANCER LA ROULETTE (HÔTE UNIQUEMENT)
function startWheelStep() {
    db.collection("rooms").doc(roomCode).update({ status: "wheel" });
}

function spinWheel() {
    if (!isHost) return;
    const wheel = document.getElementById('wheel');
    document.getElementById('spin-btn').disabled = true;
    const randomDeg = Math.floor(Math.random() * 360) + 1800; 
    wheel.style.transform = `rotate(${randomDeg}deg)`;
    
    setTimeout(() => {
        const picked = themes[Math.floor(Math.random() * themes.length)];
        db.collection("rooms").doc(roomCode).update({ theme: picked });
    }, 4000);
}

// 6. VALIDER LE TABLEAU ET PASSER AU JEU
function startGame() {
    db.collection("rooms").doc(roomCode).update({ status: "game" });
}
// Remplacement du bouton dans le HTML de façon transparente :
document.getElementById('go-grid-btn').onclick = function() {
    if (isHost) {
        db.collection("rooms").doc(roomCode).update({ status: "game" });
    }
};

function initGrid() {
    const grid = document.getElementById('grid');
    grid.innerHTML = ""; photoCount = 0; myPhotos = [];
    
    for (let i = 1; i <= maxPhotos; i++) {
        const slot = document.createElement('div');
        slot.className = 'photo-slot';
        slot.id = `slot-${i}`;
        slot.innerHTML = `<span>📷 Photo ${i}</span><input type="file" accept="image/*" onchange="previewImage(this, ${i-1})">`;
        grid.appendChild(slot);
    }
    const actionArea = document.createElement('div');
    actionArea.id = "action-area";
    actionArea.style.gridColumn = "span 2";
    actionArea.innerHTML = `<button id="validate-btn" style="background-color: #2ed573; display:none;" onclick="submitPhotos()">Valider mon œuvre ! 🗳️</button>`;
    grid.appendChild(actionArea);
}

function previewImage(input, index) {
    if (input.files && input.files[0]) {
        const reader = new FileReader();
        reader.onload = function(e) {
            const slot = input.parentElement;
            if(!slot.classList.contains('filled')) { slot.classList.add('filled'); photoCount++; }
            slot.innerHTML = `<img src="${e.target.result}">`;
            myPhotos[index] = e.target.result;
            if(photoCount === maxPhotos) document.getElementById('validate-btn').style.display = 'inline-block';
        }
        reader.readAsDataURL(input.files[0]);
    }
}

function submitPhotos() {
    document.getElementById('validate-btn').disabled = true;
    document.getElementById('validate-btn').innerText = "Envoi en cours...";
    
    db.collection("rooms").doc(roomCode).collection("players").doc(myPseudo).update({
        photos: myPhotos
    }).then(() => {
        if (isHost) {
            db.collection("rooms").doc(roomCode).update({ status: "vote" });
        } else {
            document.getElementById('grid').innerHTML = "<h3>Envoi réussi ! Attente des autres joueurs... ⏳</h3>";
        }
    });
}

// 7. ZONE DE VOTE EN TEMPS RÉEL
function initVoteZone() {
    const zone = document.getElementById('vote-zone');
    zone.innerHTML = "<p style='text-align:center;'>Chargement des galeries...</p>";

    db.collection("rooms").doc(roomCode).collection("players").onSnapshot((snapshot) => {
        zone.innerHTML = "";
        snapshot.forEach((doc) => {
            const p = doc.data();
            let card = document.createElement('div');
            
            let gridHTML = "";
            for(let i=0; i<maxPhotos; i++) {
                if(p.photos && p.photos[i]) {
                    gridHTML += `<img src="${p.photos[i]}">`;
                } else {
                    gridHTML += `<div style="width:100%; height:80px; background:#f1f2f6; border-radius:8px; display:flex; align-items:center; justify-content:center; color:#ccc;">⏳</div>`;
                }
            }

            if (p.name === myPseudo) {
                card.className = "vote-card no-btn";
                card.innerHTML = `
                    <div class="vote-author">🖼️ Tableau de ${p.name} (Toi)</div>
                    <div class="mini-grid" style="grid-template-columns: repeat(${maxPhotos === 4 ? 2 : 3}, 1fr);">${gridHTML}</div>
                    <p style="text-align:center; color:#2ed573; font-weight:bold; font-size:14px; margin-top:5px;">✨ Ton œuvre est en ligne !</p>
                `;
            } else {
                card.className = "vote-card";
                const btnStyle = hasVoted ? "background-color:#ccc; cursor:not-allowed;" : "";
                card.innerHTML = `
                    <div class="vote-author">🖼️ Tableau de ${p.name}</div>
                    <div class="mini-grid" style="grid-template-columns: repeat(${maxPhotos === 4 ? 2 : 3}, 1fr);">${gridHTML}</div>
                    <button class="vote-btn" style="${btnStyle}" ${hasVoted ? 'disabled' : ''} onclick="castVote('${p.name}')">Voter pour ${p.name} 👍</button>
                `;
            }
            zone.appendChild(card);
        });
    });
}

function castVote(targetPlayer) {
    if (hasVoted) return;
    hasVoted = true;
    
    db.collection("rooms").doc(roomCode).collection("players").doc(targetPlayer).update({
        votes: firebase.firestore.FieldValue.increment(1)
    }).then(() => {
        initVoteZone();
    });
}

// 8. CLÔTURE ET PODIUM
function showPodium() {
    if (!isHost) {
        alert("Seul l'organisateur peut clôturer les votes !");
        return;
    }
    db.collection("rooms").doc(roomCode).update({ status: "podium" });
}

function displayFinalPodium() {
    nextStep('step-podium');
    const listZone = document.getElementById('podium-list');
    listZone.innerHTML = "Calcul des résultats...";

    db.collection("rooms").doc(roomCode).collection("players").get().then((snapshot) => {
        let players = [];
        snapshot.forEach(doc => players.push(doc.data()));
        
        // Tri par nombre de votes décroissant
        players.sort((a, b) => b.votes - a.votes);
        
        listZone.innerHTML = "";
        players.forEach((p, index) => {
            let rankClass = `rank-${index}`;
            let medal = index === 0 ? "🥇" : index === 1 ? "🥈" : index === 2 ? "🥉" : "🎖️";
            
            let row = document.createElement('div');
            row.className = `podium-rank ${rankClass}`;
            row.innerHTML = `<span>${medal} ${p.name}</span> <strong>${p.votes} vote(s)</strong>`;
            listZone.appendChild(row);
        });
        
        startConfettis();
    });
}

function startConfettis() {
    const container = document.getElementById('confettis');
    container.innerHTML = "";
    for (let i = 0; i < 40; i++) {
        let conf = document.createElement('div');
        conf.className = 'confetti';
        conf.style.left = Math.random() * 100 + '%';
        conf.style.backgroundColor = ['#ff4757','#ffb7b2','#ffd6a5','#cbf3f0'][Math.floor(Math.random()*4)];
        conf.style.animationDelay = Math.random() * 2 + 's';
        container.appendChild(conf);
    }
}
