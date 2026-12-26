// ============================================
// 🔥 PHOENIX SKY HUNTER
// COMPLETE RESPONSIVE GAME.JS
// ============================================


// ============================================
// CANVAS
// ============================================

const canvas = document.getElementById("gameCanvas");
const ctx = canvas.getContext("2d");


// ============================================
// HTML ELEMENTS
// ============================================

const scoreElement = document.getElementById("score");
const livesElement = document.getElementById("lives");
const levelElement = document.getElementById("level");
const comboElement = document.getElementById("combo");

const startScreen = document.getElementById("start-screen");
const gameOverScreen = document.getElementById("game-over-screen");

const startButton = document.getElementById("start-button");
const restartButton = document.getElementById("restart-button");

const finalScoreElement =
    document.getElementById("final-score");

const pauseMessage =
    document.getElementById("pause-message");

const levelMessage =
    document.getElementById("level-message");

const levelText =
    document.getElementById("level-text");

const comboMessage =
    document.getElementById("combo-message");

const comboPopup =
    document.getElementById("combo-popup");


// ============================================
// 📱 RESPONSIVE CANVAS
// ============================================

function resizeCanvas() {

    const rect =
        canvas.getBoundingClientRect();

    const width =
        Math.max(
            1,
            Math.floor(rect.width)
        );

    const height =
        Math.max(
            1,
            Math.floor(rect.height)
        );


    // Only resize when necessary.
    // This prevents unnecessary canvas resets.

    if (
        canvas.width !== width ||
        canvas.height !== height
    ) {

        canvas.width = width;

        canvas.height = height;

    }

}


resizeCanvas();


window.addEventListener(
    "resize",
    resizeCanvas
);


window.addEventListener(
    "orientationchange",
    function() {

        setTimeout(
            resizeCanvas,
            150
        );

    }
);


// ============================================
// 🖼️ IMAGES
// ============================================

const phoenixImage = new Image();

phoenixImage.src =
    "assets/phoenix.png";


const coinImage = new Image();

coinImage.src =
    "assets/coin.png";


const backgroundImage = new Image();

backgroundImage.src =
    "assets/background.jpg";


// ============================================
// 🔊 SOUND EFFECTS
// ============================================

const coinSound =
    new Audio(
        "assets/sounds/coin.mp3"
    );


const hitSound =
    new Audio(
        "assets/sounds/hit.mp3"
    );


const levelUpSound =
    new Audio(
        "assets/sounds/levelup.mp3"
    );


const gameOverSound =
    new Audio(
        "assets/sounds/gameover.mp3"
    );


// ============================================
// SOUND VOLUME
// ============================================

coinSound.volume = 0.4;

hitSound.volume = 0.5;

levelUpSound.volume = 0.5;

gameOverSound.volume = 0.6;


// ============================================
// 🔊 PLAY SOUND
// ============================================

function playSound(sound) {

    sound.currentTime = 0;

    sound.play().catch(() => {

        // Browser may block audio
        // until the player interacts
        // with the page.

    });

}


// ============================================
// GAME STATE
// ============================================

let gameRunning = false;

let gamePaused = false;

let score = 0;

let lives = 3;

let level = 1;

let combo = 0;


let coins = [];

let obstacles = [];

let particles = [];

let scorePopups = [];


let backgroundOffset = 0;


let coinTimer = 0;

let obstacleTimer = 0;


let lastTime = 0;

let animationId;


// ============================================
// 🎯 DIFFICULTY SYSTEM
// ============================================

function getDifficulty() {

    return 1 + score / 30;

}


// ============================================
// 🌎 WORLD SPEED
// Gradually increases with score
// ============================================

function getWorldSpeed() {

    return Math.min(
        10,
        3 + score * 0.045
    );

}


// ============================================
// 🔥 OBSTACLE SPEED
// ============================================

function getObstacleSpeed() {

    return Math.min(
        11,
        3.5 + score * 0.055
    );

}


// ============================================
// 🪨 OBSTACLE SPAWN RATE
// Gets faster over time
// ============================================

function getObstacleSpawnTime() {

    return Math.max(
        700,
        2300 - score * 10
    );

}


// ============================================
// 🪙 COIN SPAWN RATE
// ============================================

function getCoinSpawnTime() {

    return Math.max(
        400,
        1100 - score * 4
    );

}


// ============================================
// ⌨️ KEYBOARD CONTROLS
// ============================================

const keys = {};


document.addEventListener(
    "keydown",
    function(event) {

        keys[
            event.key.toLowerCase()
        ] = true;


        if (
            event.key === "ArrowUp" ||
            event.key === "ArrowDown" ||
            event.key === "ArrowLeft" ||
            event.key === "ArrowRight"
        ) {

            event.preventDefault();

        }


        // P = Pause

        if (
            event.key.toLowerCase() === "p"
        ) {

            togglePause();

        }

    }
);


document.addEventListener(
    "keyup",
    function(event) {

        keys[
            event.key.toLowerCase()
        ] = false;

    }
);


// ============================================
// 📱 MOBILE TOUCH CONTROLS
// ============================================

let touchActive = false;


// ============================================
// TOUCH START
// ============================================

canvas.addEventListener(
    "touchstart",
    function(event) {

        event.preventDefault();


        if (
            !gameRunning ||
            gamePaused
        ) {

            return;

        }


        touchActive = true;


        movePhoenixToTouch(
            event.touches[0]
        );

    },
    {
        passive: false
    }
);


// ============================================
// TOUCH MOVE
// ============================================

canvas.addEventListener(
    "touchmove",
    function(event) {

        event.preventDefault();


        if (
            !touchActive ||
            !gameRunning ||
            gamePaused
        ) {

            return;

        }


        movePhoenixToTouch(
            event.touches[0]
        );

    },
    {
        passive: false
    }
);


// ============================================
// TOUCH END
// ============================================

canvas.addEventListener(
    "touchend",
    function(event) {

        event.preventDefault();

        touchActive = false;

    },
    {
        passive: false
    }
);


// ============================================
// TOUCH CANCEL
// ============================================

canvas.addEventListener(
    "touchcancel",
    function() {

        touchActive = false;

    }
);


// ============================================
// 🦅 MOVE PHOENIX TO FINGER
// ============================================

function movePhoenixToTouch(touch) {

    const rect =
        canvas.getBoundingClientRect();


    // Convert screen coordinates
    // into actual canvas coordinates.

    const scaleX =
        canvas.width /
        rect.width;


    const scaleY =
        canvas.height /
        rect.height;


    const touchX =
        (
            touch.clientX -
            rect.left
        ) * scaleX;


    const touchY =
        (
            touch.clientY -
            rect.top
        ) * scaleY;


    phoenix.x =
        touchX;


    phoenix.y =
        touchY;


    // ========================================
    // KEEP PHOENIX INSIDE SCREEN
    // ========================================

    if (
        phoenix.x < 80
    ) {

        phoenix.x = 80;

    }


    if (
        phoenix.x >
        canvas.width * 0.55
    ) {

        phoenix.x =
            canvas.width * 0.55;

    }


    if (
        phoenix.y < 70
    ) {

        phoenix.y = 70;

    }


    if (
        phoenix.y >
        canvas.height - 70
    ) {

        phoenix.y =
            canvas.height - 70;

    }

}


// ============================================
// 🦅 PHOENIX
// ============================================

const phoenix = {

    x: 180,

    y: 300,

    width: 125,

    height: 100,

    speed: 6,

    bob: 0

};


// ============================================
// RESET PHOENIX
// ============================================

function resetPhoenix() {

    phoenix.x = 180;

    phoenix.y =
        canvas.height / 2;

    phoenix.bob = 0;

}


// ============================================
// UPDATE PHOENIX
// ============================================

function updatePhoenix() {

    const movementSpeed =
        phoenix.speed;


    // ========================================
    // UP
    // ========================================

    if (
        keys["w"] ||
        keys["arrowup"]
    ) {

        phoenix.y -=
            movementSpeed;

    }


    // ========================================
    // DOWN
    // ========================================

    if (
        keys["s"] ||
        keys["arrowdown"]
    ) {

        phoenix.y +=
            movementSpeed;

    }


    // ========================================
    // LEFT
    // ========================================

    if (
        keys["a"] ||
        keys["arrowleft"]
    ) {

        phoenix.x -=
            movementSpeed;

    }


    // ========================================
    // RIGHT
    // ========================================

    if (
        keys["d"] ||
        keys["arrowright"]
    ) {

        phoenix.x +=
            movementSpeed;

    }


    // ========================================
    // NATURAL FLYING MOVEMENT
    // ========================================

    phoenix.bob += 0.08;

    phoenix.y +=
        Math.sin(
            phoenix.bob
        ) * 1.2;


    // ========================================
    // KEEP PHOENIX INSIDE SCREEN
    // ========================================

    if (
        phoenix.x < 80
    ) {

        phoenix.x = 80;

    }


    if (
        phoenix.x >
        canvas.width * 0.55
    ) {

        phoenix.x =
            canvas.width * 0.55;

    }


    if (
        phoenix.y < 70
    ) {

        phoenix.y = 70;

    }


    if (
        phoenix.y >
        canvas.height - 70
    ) {

        phoenix.y =
            canvas.height - 70;

    }

}


// ============================================
// 🎨 DRAW PHOENIX
// ============================================

function drawPhoenix() {

    ctx.save();


    const x =
        phoenix.x -
        phoenix.width / 2;


    const y =
        phoenix.y -
        phoenix.height / 2;


    // ========================================
    // ACTUAL PHOENIX IMAGE
    // ========================================

    if (
        phoenixImage.complete &&
        phoenixImage.naturalWidth > 0
    ) {

        ctx.shadowColor =
            "#ff4500";

        ctx.shadowBlur =
            25;


        ctx.drawImage(
            phoenixImage,
            x,
            y,
            phoenix.width,
            phoenix.height
        );


        ctx.restore();

        return;

    }


    // ========================================
    // FALLBACK PHOENIX
    // ========================================

    ctx.fillStyle =
        "#ff6a00";

    ctx.shadowColor =
        "#ff4500";

    ctx.shadowBlur =
        25;


    ctx.beginPath();


    ctx.ellipse(
        phoenix.x,
        phoenix.y,
        40,
        25,
        0,
        0,
        Math.PI * 2
    );


    ctx.fill();


    // Head

    ctx.fillStyle =
        "#ff9d00";


    ctx.beginPath();


    ctx.arc(
        phoenix.x + 35,
        phoenix.y - 15,
        20,
        0,
        Math.PI * 2
    );


    ctx.fill();


    // Beak

    ctx.fillStyle =
        "#ffd700";


    ctx.beginPath();


    ctx.moveTo(
        phoenix.x + 50,
        phoenix.y - 15
    );


    ctx.lineTo(
        phoenix.x + 78,
        phoenix.y - 5
    );


    ctx.lineTo(
        phoenix.x + 50,
        phoenix.y
    );


    ctx.closePath();


    ctx.fill();


    ctx.restore();

}


// ============================================
// 🪙 CREATE COIN
// ============================================

function createCoin() {

    const coin = {

        x:
            canvas.width + 50,

        y:
            Math.random() *
            (
                canvas.height - 150
            ) + 75,

        radius: 22,

        speed:
            getWorldSpeed(),

        value: 1,

        rotation: 0,

        pulse: 0

    };


    coins.push(coin);

}


// ============================================
// 🎨 DRAW COIN
// ============================================

function drawCoin(coin) {

    ctx.save();


    ctx.translate(
        coin.x,
        coin.y
    );


    coin.rotation += 0.06;

    coin.pulse += 0.08;


    ctx.rotate(
        coin.rotation
    );


    const pulseSize =
        Math.sin(
            coin.pulse
        ) * 2;


    const size =
        coin.radius * 2 +
        pulseSize;


    // ========================================
    // ACTUAL COIN IMAGE
    // ========================================

    if (
        coinImage.complete &&
        coinImage.naturalWidth > 0
    ) {

        ctx.shadowColor =
            "#ffd700";

        ctx.shadowBlur =
            20;


        ctx.drawImage(
            coinImage,
            -size / 2,
            -size / 2,
            size,
            size
        );


        ctx.restore();

        return;

    }


    // ========================================
    // FALLBACK COIN
    // ========================================

    ctx.fillStyle =
        "#ffd700";

    ctx.shadowColor =
        "#ffd700";

    ctx.shadowBlur =
        20;


    ctx.beginPath();


    ctx.arc(
        0,
        0,
        coin.radius,
        0,
        Math.PI * 2
    );


    ctx.fill();


    ctx.fillStyle =
        "#ffae00";


    ctx.beginPath();


    ctx.arc(
        0,
        0,
        coin.radius - 5,
        0,
        Math.PI * 2
    );


    ctx.fill();


    ctx.restore();

}


// ============================================
// 🪨 CREATE OBSTACLE
// ============================================

function createObstacle() {

    const roll =
        Math.random();


    // ========================================
    // NORMAL ROCK
    // ========================================

    if (
        roll < 0.40
    ) {

        createRock();

        return;

    }


    // ========================================
    // FIREBALL
    // Unlock at 15 score
    // ========================================

    if (
        roll < 0.65 &&
        score >= 15
    ) {

        createFireball();

        return;

    }


    // ========================================
    // MOVING OBSTACLE
    // Unlock at 35 score
    // ========================================

    if (
        roll < 0.85 &&
        score >= 35
    ) {

        createMovingObstacle();

        return;

    }


    // ========================================
    // FIRE WALL
    // Unlock at 70 score
    // ========================================

    if (
        score >= 70
    ) {

        createFireWall();

        return;

    }


    createRock();

}


// ============================================
// 🪨 CREATE ROCK
// ============================================

function createRock() {

    const size =
        Math.random() * 35 + 45;


    obstacles.push({

        type: "rock",

        x:
            canvas.width + size,

        y:
            Math.random() *
            (
                canvas.height - 170
            ) + 85,

        width: size,

        height: size,

        speed:
            getObstacleSpeed(),

        rotation:
            Math.random() *
            Math.PI

    });

}


// ============================================
// 🔥 CREATE FIREBALL
// ============================================

function createFireball() {

    const size =
        Math.random() * 20 + 25;


    obstacles.push({

        type: "fireball",

        x:
            canvas.width + size,

        y:
            Math.random() *
            (
                canvas.height - 150
            ) + 75,

        width: size,

        height: size,

        speed:
            getObstacleSpeed() + 1.5,

        rotation: 0

    });

}


// ============================================
// 🌪️ CREATE MOVING OBSTACLE
// ============================================

function createMovingObstacle() {

    const size = 50;


    obstacles.push({

        type: "moving",

        x:
            canvas.width + size,

        y:
            canvas.height / 2,

        baseY:
            canvas.height / 2,

        width: size,

        height: size,

        speed:
            getObstacleSpeed(),

        movement:
            Math.random() *
            Math.PI * 2,

        movementSpeed:
            0.04 +
            level * 0.002

    });

}


// ============================================
// 🔥 CREATE FIRE WALL
// ============================================

function createFireWall() {

    const gapSize =
        Math.max(
            150,
            260 - score * 0.4
        );


    const gapCenter =
        Math.random() *
        (
            canvas.height - 160
        ) + 80;


    const thickness = 50;


    // ========================================
    // TOP
    // ========================================

    const topHeight =
        gapCenter -
        gapSize / 2 -
        thickness / 2;


    obstacles.push({

        type: "wall-top",

        x:
            canvas.width + thickness,

        y: 0,

        width: thickness,

        height:
            Math.max(
                0,
                topHeight
            ),

        speed:
            getObstacleSpeed()

    });


    // ========================================
    // BOTTOM
    // ========================================

    const bottomY =
        gapCenter +
        gapSize / 2;


    obstacles.push({

        type: "wall-bottom",

        x:
            canvas.width + thickness,

        y:
            bottomY,

        width: thickness,

        height:
            Math.max(
                0,
                canvas.height - bottomY
            ),

        speed:
            getObstacleSpeed()

    });

}


// ============================================
// 🎯 OBSTACLE COLLISION
// ============================================

function checkObstacleCollision(obstacle) {

    // ========================================
    // PHOENIX HITBOX
    // Slightly generous so obstacles
    // feel fair.
    // ========================================

    const phoenixLeft =
        phoenix.x -
        phoenix.width / 2 +
        12;


    const phoenixRight =
        phoenix.x +
        phoenix.width / 2 -
        12;


    const phoenixTop =
        phoenix.y -
        phoenix.height / 2 +
        12;


    const phoenixBottom =
        phoenix.y +
        phoenix.height / 2 -
        12;


    // ========================================
    // WALL COLLISION
    // ========================================

    if (
        obstacle.type === "wall-top" ||
        obstacle.type === "wall-bottom"
    ) {

        const obstacleLeft =
            obstacle.x -
            obstacle.width / 2;


        const obstacleRight =
            obstacle.x +
            obstacle.width / 2;


        const obstacleTop =
            obstacle.y;


        const obstacleBottom =
            obstacle.y +
            obstacle.height;


        return (
            phoenixRight >
            obstacleLeft &&

            phoenixLeft <
            obstacleRight &&

            phoenixBottom >
            obstacleTop &&

            phoenixTop <
            obstacleBottom
        );

    }


    // ========================================
    // CIRCULAR COLLISION
    // Fireball / Moving obstacle
    // ========================================

    if (
        obstacle.type === "fireball" ||
        obstacle.type === "moving"
    ) {

        const radius =
            obstacle.width / 2;


        const closestX =
            Math.max(
                phoenixLeft,
                Math.min(
                    obstacle.x,
                    phoenixRight
                )
            );


        const closestY =
            Math.max(
                phoenixTop,
                Math.min(
                    obstacle.y,
                    phoenixBottom
                )
            );


        const dx =
            obstacle.x -
            closestX;


        const dy =
            obstacle.y -
            closestY;


        const distanceSquared =
            dx * dx +
            dy * dy;


        return (
            distanceSquared <
            radius * radius
        );

    }


    // ========================================
    // ROCK COLLISION
    // ========================================

    const obstacleLeft =
        obstacle.x -
        obstacle.width / 2;


    const obstacleRight =
        obstacle.x +
        obstacle.width / 2;


    const obstacleTop =
        obstacle.y -
        obstacle.height / 2;


    const obstacleBottom =
        obstacle.y +
        obstacle.height / 2;


    return (
        phoenixRight >
        obstacleLeft &&

        phoenixLeft <
        obstacleRight &&

        phoenixBottom >
        obstacleTop &&

        phoenixTop <
        obstacleBottom
    );

}


// ============================================
// 🪨 UPDATE OBSTACLES
// ============================================

function updateObstacles() {

    for (
        let i = obstacles.length - 1;

        i >= 0;

        i--
    ) {

        const obstacle =
            obstacles[i];


        // ========================================
        // MOVE OBSTACLE
        // ========================================

        obstacle.x -=
            obstacle.speed;


        // ========================================
        // MOVING OBSTACLE
        // ========================================

        if (
            obstacle.type === "moving"
        ) {

            obstacle.movement +=
                obstacle.movementSpeed;


            obstacle.y =
                obstacle.baseY +
                Math.sin(
                    obstacle.movement
                ) * 110;

        }


        // ========================================
        // COLLISION
        // ========================================

        if (
            checkObstacleCollision(
                obstacle
            )
        ) {

            hitPhoenix();


            // Remove immediately
            // so it cannot hit repeatedly.

            obstacles.splice(
                i,
                1
            );


            continue;

        }


        // ========================================
        // REMOVE OFFSCREEN OBSTACLE
        // ========================================

        if (
            obstacle.x <
            -obstacle.width -
            100
        ) {

            obstacles.splice(
                i,
                1
            );

        }

    }

}


// ============================================
// 🎨 DRAW OBSTACLE
// ============================================

function drawObstacle(obstacle) {

    ctx.save();


    ctx.translate(
        obstacle.x,
        obstacle.y
    );


    // ========================================
    // ROCK
    // ========================================

    if (
        obstacle.type === "rock"
    ) {

        obstacle.rotation +=
            0.01;


        ctx.rotate(
            obstacle.rotation
        );


        ctx.shadowColor =
            "#ff4500";

        ctx.shadowBlur =
            15;

        ctx.fillStyle =
            "#34243d";


        ctx.beginPath();


        ctx.moveTo(
            -obstacle.width / 2,
            obstacle.height / 3
        );


        ctx.lineTo(
            -obstacle.width / 3,
            -obstacle.height / 2
        );


        ctx.lineTo(
            obstacle.width / 4,
            -obstacle.height / 2
        );


        ctx.lineTo(
            obstacle.width / 2,
            0
        );


        ctx.lineTo(
            obstacle.width / 3,
            obstacle.height / 2
        );


        ctx.lineTo(
            -obstacle.width / 3,
            obstacle.height / 2
        );


        ctx.closePath();


        ctx.fill();

    }


    // ========================================
    // FIREBALL
    // ========================================

    if (
        obstacle.type === "fireball"
    ) {

        obstacle.rotation +=
            0.08;


        ctx.rotate(
            obstacle.rotation
        );


        ctx.shadowColor =
            "#ff2200";

        ctx.shadowBlur =
            30;

        ctx.fillStyle =
            "#ff4500";


        ctx.beginPath();


        ctx.arc(
            0,
            0,
            obstacle.width / 2,
            0,
            Math.PI * 2
        );


        ctx.fill();


        ctx.fillStyle =
            "#ffd700";


        ctx.beginPath();


        ctx.arc(
            -5,
            -5,
            obstacle.width / 4,
            0,
            Math.PI * 2
        );


        ctx.fill();

    }


    // ========================================
    // MOVING OBSTACLE
    // ========================================

    if (
        obstacle.type === "moving"
    ) {

        ctx.shadowColor =
            "#ff2200";

        ctx.shadowBlur =
            25;

        ctx.fillStyle =
            "#5b1830";


        ctx.beginPath();


        ctx.arc(
            0,
            0,
            obstacle.width / 2,
            0,
            Math.PI * 2
        );


        ctx.fill();


        ctx.strokeStyle =
            "#ff5a00";

        ctx.lineWidth = 4;


        ctx.stroke();

    }


    ctx.restore();


    // ========================================
    // FIRE WALLS
    // ========================================

    if (
        obstacle.type === "wall-top" ||
        obstacle.type === "wall-bottom"
    ) {

        ctx.save();


        ctx.shadowColor =
            "#ff2200";

        ctx.shadowBlur =
            25;

        ctx.fillStyle =
            "#b52b14";


        ctx.fillRect(

            obstacle.x -
            obstacle.width / 2,

            obstacle.y,

            obstacle.width,

            obstacle.height

        );


        // Fire spots

        ctx.fillStyle =
            "#ff6a00";


        for (
            let y = obstacle.y;

            y <
            obstacle.y +
            obstacle.height;

            y += 30
        ) {

            ctx.beginPath();


            ctx.arc(
                obstacle.x,
                y,
                8,
                0,
                Math.PI * 2
            );


            ctx.fill();

        }


        ctx.restore();

    }

}


// ============================================
// 🪙 UPDATE COINS
// ============================================

function updateCoins() {

    for (
        let i = coins.length - 1;

        i >= 0;

        i--
    ) {

        const coin =
            coins[i];


        coin.x -=
            coin.speed;


        // ====================================
        // COIN CAUGHT
        // ====================================

        if (
            checkCoinCollision(
                coin
            )
        ) {

            collectCoin(
                coin
            );


            coins.splice(
                i,
                1
            );


            continue;

        }


        // ====================================
        // COIN MISSED
        // ====================================

        if (
            coin.x < -50
        ) {

            coins.splice(
                i,
                1
            );


            combo = 0;


            comboElement.textContent =
                combo;

        }

    }

}


// ============================================
// 🪙 WHOLE BODY COIN COLLISION
// ============================================

function checkCoinCollision(coin) {

    // ========================================
    // PHOENIX BODY HITBOX
    // ========================================

    const phoenixLeft =
        phoenix.x -
        phoenix.width / 2 +
        10;


    const phoenixRight =
        phoenix.x +
        phoenix.width / 2 -
        10;


    const phoenixTop =
        phoenix.y -
        phoenix.height / 2 +
        10;


    const phoenixBottom =
        phoenix.y +
        phoenix.height / 2 -
        10;


    // ========================================
    // FIND CLOSEST POINT
    // ========================================

    const closestX =
        Math.max(
            phoenixLeft,
            Math.min(
                coin.x,
                phoenixRight
            )
        );


    const closestY =
        Math.max(
            phoenixTop,
            Math.min(
                coin.y,
                phoenixBottom
            )
        );


    const dx =
        coin.x -
        closestX;


    const dy =
        coin.y -
        closestY;


    const distanceSquared =
        dx * dx +
        dy * dy;


    // ========================================
    // GENEROUS CATCH RANGE
    // ========================================

    const catchRadius =
        coin.radius + 8;


    return (
        distanceSquared <
        catchRadius *
        catchRadius
    );

}


// ============================================
// 🪙 COLLECT COIN
// ============================================

function collectCoin(coin) {

    score++;

    combo++;


    // ========================================
    // SOUND
    // ========================================

    playSound(
        coinSound
    );


    // ========================================
    // VISUAL EFFECT
    // ========================================

    createCoinEffect(
        coin.x,
        coin.y,
        coin.value
    );


    // ========================================
    // COMBO BONUS
    // ========================================

    if (
        combo >= 5 &&
        combo % 5 === 0
    ) {

        score += 2;

        showCombo();

    }


    scoreElement.textContent =
        score;


    comboElement.textContent =
        combo;


    updateLevel();

}


// ============================================
// 💥 HIT PHOENIX
// ============================================

function hitPhoenix() {

    lives--;


    // ========================================
    // SOUND
    // ========================================

    playSound(
        hitSound
    );


    livesElement.textContent =
        lives;


    // ========================================
    // RESET COMBO
    // ========================================

    combo = 0;


    comboElement.textContent =
        combo;


    // ========================================
    // KNOCK PHOENIX BACKWARDS
    // ========================================

    phoenix.x -= 35;


    // ========================================
    // EXPLOSION
    // ========================================

    createExplosion(
        phoenix.x,
        phoenix.y
    );


    // ========================================
    // GAME OVER
    // ========================================

    if (
        lives <= 0
    ) {

        endGame();

    }

}


// ============================================
// 💥 EXPLOSION
// ============================================

function createExplosion(
    x,
    y
) {

    for (
        let i = 0;

        i < 30;

        i++
    ) {

        particles.push({

            x: x,

            y: y,

            vx:
                (
                    Math.random() -
                    0.5
                ) * 7,

            vy:
                (
                    Math.random() -
                    0.5
                ) * 7,

            life: 40,

            size:
                Math.random() * 5 + 2

        });

    }

}


// ============================================
// ✨ COIN EFFECT
// ============================================

function createCoinEffect(
    x,
    y,
    value
) {

    // ========================================
    // FLOATING +1
    // ========================================

    scorePopups.push({

        x: x,

        y: y,

        value: value,

        life: 45,

        maxLife: 45,

        scale: 1

    });


    // ========================================
    // GOLD PARTICLE BURST
    // ========================================

    for (
        let i = 0;

        i < 16;

        i++
    ) {

        const angle =
            Math.random() *
            Math.PI *
            2;


        const speed =
            Math.random() * 4 + 2;


        particles.push({

            x: x,

            y: y,

            vx:
                Math.cos(angle) *
                speed,

            vy:
                Math.sin(angle) *
                speed,

            life: 35,

            size:
                Math.random() * 4 + 2

        });

    }

}


// ============================================
// ✨ UPDATE PARTICLES
// ============================================

function updateParticles() {

    for (
        let i = particles.length - 1;

        i >= 0;

        i--
    ) {

        const particle =
            particles[i];


        particle.x +=
            particle.vx;


        particle.y +=
            particle.vy;


        particle.vx *=
            0.98;


        particle.vy *=
            0.98;


        particle.life--;


        if (
            particle.life <= 0
        ) {

            particles.splice(
                i,
                1
            );

        }

    }

}


// ============================================
// 🎨 DRAW PARTICLES
// ============================================

function drawParticles() {

    for (
        const particle of particles
    ) {

        ctx.save();


        ctx.globalAlpha =
            particle.life / 40;


        ctx.shadowColor =
            "#ffd700";

        ctx.shadowBlur =
            10;


        ctx.fillStyle =
            "#ffb000";


        ctx.beginPath();


        ctx.arc(
            particle.x,
            particle.y,
            particle.size || 4,
            0,
            Math.PI * 2
        );


        ctx.fill();


        ctx.restore();

    }

}


// ============================================
// UPDATE SCORE POPUPS
// ============================================

function updateScorePopups() {

    for (
        let i =
            scorePopups.length - 1;

        i >= 0;

        i--
    ) {

        const popup =
            scorePopups[i];


        popup.y -=
            1.2;


        popup.life--;


        popup.scale +=
            0.01;


        if (
            popup.life <= 0
        ) {

            scorePopups.splice(
                i,
                1
            );

        }

    }

}


// ============================================
// DRAW SCORE POPUPS
// ============================================

function drawScorePopups() {

    for (
        const popup of scorePopups
    ) {

        ctx.save();


        ctx.globalAlpha =
            popup.life /
            popup.maxLife;


        ctx.translate(
            popup.x,
            popup.y
        );


        ctx.scale(
            popup.scale,
            popup.scale
        );


        ctx.fillStyle =
            "#ffd700";


        ctx.strokeStyle =
            "#ff4500";


        ctx.lineWidth = 3;


        ctx.font =
            "bold 28px Arial";


        ctx.textAlign =
            "center";


        ctx.strokeText(
            "+" + popup.value,
            0,
            0
        );


        ctx.fillText(
            "+" + popup.value,
            0,
            0
        );


        ctx.restore();

    }

}


// ============================================
// 🔥 LEVEL SYSTEM
// ============================================

function updateLevel() {

    const newLevel =
        Math.floor(
            score / 15
        ) + 1;


    if (
        newLevel !== level
    ) {

        level =
            newLevel;


        levelElement.textContent =
            level;


        showLevelUp();

    }

}


// ============================================
// 🔥 LEVEL UP MESSAGE
// ============================================

function showLevelUp() {

    playSound(
        levelUpSound
    );


    levelText.textContent =
        "LEVEL " +
        level;


    levelMessage.classList.remove(
        "hidden"
    );


    setTimeout(
        function() {

            levelMessage.classList.add(
                "hidden"
            );

        },
        1400
    );

}


// ============================================
// ⚡ COMBO MESSAGE
// ============================================

function showCombo() {

    comboPopup.textContent =
        combo;


    comboMessage.classList.remove(
        "hidden"
    );


    setTimeout(
        function() {

            comboMessage.classList.add(
                "hidden"
            );

        },
        800
    );

}


// ============================================
// 🌌 BACKGROUND
// ============================================

function drawBackground() {

    const speed =
        getWorldSpeed();


    backgroundOffset -=
        speed * 0.35;


    // ========================================
    // ACTUAL BACKGROUND IMAGE
    // ========================================

    if (
        backgroundImage.complete &&
        backgroundImage.naturalWidth > 0
    ) {

        const width =
            canvas.width;


        const height =
            canvas.height;


        if (
            width <= 0 ||
            height <= 0
        ) {

            return;

        }


        let x =
            backgroundOffset % width;


        if (
            x > 0
        ) {

            x -= width;

        }


        ctx.drawImage(
            backgroundImage,
            x,
            0,
            width,
            height
        );


        ctx.drawImage(
            backgroundImage,
            x + width,
            0,
            width,
            height
        );


        return;

    }


    // ========================================
    // FALLBACK BACKGROUND
    // ========================================

    const gradient =
        ctx.createLinearGradient(
            0,
            0,
            0,
            canvas.height
        );


    gradient.addColorStop(
        0,
        "#10042a"
    );


    gradient.addColorStop(
        0.5,
        "#42105f"
    );


    gradient.addColorStop(
        1,
        "#8b2635"
    );


    ctx.fillStyle =
        gradient;


    ctx.fillRect(
        0,
        0,
        canvas.width,
        canvas.height
    );

}


// ============================================
// 🎨 DRAW EVERYTHING
// ============================================

function draw() {

    drawBackground();


    // ========================================
    // COINS
    // ========================================

    for (
        const coin of coins
    ) {

        drawCoin(
            coin
        );

    }


    // ========================================
    // OBSTACLES
    // ========================================

    for (
        const obstacle of obstacles
    ) {

        drawObstacle(
            obstacle
        );

    }


    // ========================================
    // PHOENIX
    // ========================================

    drawPhoenix();


    // ========================================
    // PARTICLES
    // ========================================

    drawParticles();


    // ========================================
    // SCORE POPUPS
    // ========================================

    drawScorePopups();

}


// ============================================
// 🎮 MAIN GAME LOOP
// ============================================

function gameLoop(timestamp) {

    if (
        !gameRunning
    ) {

        return;

    }


    // ========================================
    // PAUSED
    // ========================================

    if (
        gamePaused
    ) {

        animationId =
            requestAnimationFrame(
                gameLoop
            );

        return;

    }


    // ========================================
    // DELTA TIME
    // ========================================

    const deltaTime =
        timestamp -
        lastTime;


    lastTime =
        timestamp;


    // ========================================
    // UPDATE
    // ========================================

    updatePhoenix();

    updateCoins();

    updateObstacles();

    updateParticles();

    updateScorePopups();


    // ========================================
    // SPAWN COINS
    // ========================================

    coinTimer +=
        deltaTime;


    if (
        coinTimer >
        getCoinSpawnTime()
    ) {

        createCoin();

        coinTimer = 0;

    }


    // ========================================
    // SPAWN OBSTACLES
    // ========================================

    obstacleTimer +=
        deltaTime;


    if (
        obstacleTimer >
        getObstacleSpawnTime()
    ) {

        createObstacle();

        obstacleTimer = 0;

    }


    // ========================================
    // DRAW
    // ========================================

    draw();


    // ========================================
    // NEXT FRAME
    // ========================================

    animationId =
        requestAnimationFrame(
            gameLoop
        );

}


// ============================================
// ▶️ START GAME
// ============================================

function startGame() {

    // ========================================
    // RESET GAME
    // ========================================

    score = 0;

    lives = 3;

    level = 1;

    combo = 0;


    coins = [];

    obstacles = [];

    particles = [];

    scorePopups = [];


    coinTimer = 0;

    obstacleTimer = 0;

    backgroundOffset = 0;


    gameRunning = true;

    gamePaused = false;

    touchActive = false;


    // ========================================
    // MAKE SURE CANVAS IS CURRENT SIZE
    // ========================================

    resizeCanvas();


    // ========================================
    // HUD
    // ========================================

    scoreElement.textContent =
        score;


    livesElement.textContent =
        lives;


    levelElement.textContent =
        level;


    comboElement.textContent =
        combo;


    // ========================================
    // PHOENIX
    // ========================================

    resetPhoenix();


    // ========================================
    // SCREENS
    // ========================================

    startScreen.classList.add(
        "hidden"
    );


    gameOverScreen.classList.add(
        "hidden"
    );


    pauseMessage.classList.add(
        "hidden"
    );


    levelMessage.classList.add(
        "hidden"
    );


    comboMessage.classList.add(
        "hidden"
    );


    // ========================================
    // START ANIMATION
    // ========================================

    lastTime =
        performance.now();


    cancelAnimationFrame(
        animationId
    );


    animationId =
        requestAnimationFrame(
            gameLoop
        );

}


// ============================================
// 💀 GAME OVER
// ============================================

function endGame() {

    gameRunning = false;

    gamePaused = false;

    touchActive = false;


    // ========================================
    // SOUND
    // ========================================

    playSound(
        gameOverSound
    );


    // ========================================
    // FINAL SCORE
    // ========================================

    finalScoreElement.textContent =
        score;


    // ========================================
    // SHOW GAME OVER
    // ========================================

    gameOverScreen.classList.remove(
        "hidden"
    );


    pauseMessage.classList.add(
        "hidden"
    );


    cancelAnimationFrame(
        animationId
    );

}


// ============================================
// ⏸️ PAUSE
// ============================================

function togglePause() {

    if (
        !gameRunning
    ) {

        return;

    }


    gamePaused =
        !gamePaused;


    if (
        gamePaused
    ) {

        touchActive = false;


        pauseMessage.classList.remove(
            "hidden"
        );

    } else {

        pauseMessage.classList.add(
            "hidden"
        );


        lastTime =
            performance.now();

    }

}


// ============================================
// 🖱️ BUTTON EVENTS
// ============================================

startButton.addEventListener(
    "click",
    startGame
);


restartButton.addEventListener(
    "click",
    startGame
);


// ============================================
// 📱 PREVENT MOBILE GESTURES
// ============================================

document.addEventListener(
    "gesturestart",
    function(event) {

        event.preventDefault();

    }
);


document.addEventListener(
    "gesturechange",
    function(event) {

        event.preventDefault();

    }
);


document.addEventListener(
    "gestureend",
    function(event) {

        event.preventDefault();

    }
);


// ============================================
// 🎨 INITIAL DRAW
// ============================================

resizeCanvas();

drawBackground();

drawPhoenix();