/* ============================================
   welcome.js — 引导页交互 + 彩花特效
   ============================================ */

// ── 彩花系统 ──
const canvas = document.getElementById('confettiCanvas');
const ctx = canvas.getContext('2d');
let particles = [];
let animId = null;

function resizeCanvas() {
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
}

function randomColor() {
    const colors = ['#7c5cfc', '#6366f1', '#a78bfa', '#22c55e', '#f59e0b', '#ef4444', '#3b82f6', '#ec4899'];
    return colors[Math.floor(Math.random() * colors.length)];
}

function createParticle(x, y) {
    return {
        x, y,
        vx: (Math.random() - 0.5) * 8,
        vy: (Math.random() * -10) - 4,
        size: Math.random() * 8 + 4,
        color: randomColor(),
        rotation: Math.random() * Math.PI * 2,
        rotSpeed: (Math.random() - 0.5) * 0.3,
        shape: Math.random() > 0.5 ? 'rect' : 'circle',
        gravity: 0.35,
        alpha: 1
    };
}

function burst(count = 120) {
    resizeCanvas();
    canvas.style.display = 'block';
    const cx = window.innerWidth / 2;
    const cy = window.innerHeight * 0.4;
    for (let i = 0; i < count; i++) {
        particles.push(createParticle(cx + (Math.random() - 0.5) * 60, cy));
    }
}

function animate() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    particles = particles.filter(p => p.alpha > 0.02);

    for (const p of particles) {
        p.x += p.vx;
        p.y += p.vy;
        p.vy += p.gravity;
        p.vx *= 0.99;
        p.rotation += p.rotSpeed;
        p.alpha -= 0.012;

        ctx.save();
        ctx.globalAlpha = Math.max(0, p.alpha);
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rotation);
        ctx.fillStyle = p.color;
        if (p.shape === 'rect') {
            ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
        } else {
            ctx.beginPath();
            ctx.arc(0, 0, p.size / 2, 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.restore();
    }

    if (particles.length > 0) {
        animId = requestAnimationFrame(animate);
    } else {
        canvas.style.display = 'none';
    }
}

function launchConfetti() {
    if (animId) cancelAnimationFrame(animId);
    particles = [];
    burst(150);
    animate();
    // 二次喷发
    setTimeout(() => burst(80), 400);
}

// ── UI 逻辑 ──
const mainContent = document.getElementById('mainContent');
const successMsg = document.getElementById('successMsg');

document.getElementById('openSettings').addEventListener('click', () => {
    chrome.runtime.openOptionsPage();
});

document.getElementById('doneBtn').addEventListener('click', () => {
    // 标记所有步骤完成
    ['step1', 'step2', 'step3'].forEach(id => {
        document.getElementById(id).classList.add('completed');
    });

    setTimeout(() => {
        // 切换到成功界面 + 彩花
        mainContent.style.display = 'none';
        successMsg.style.display = 'block';
        launchConfetti();
    }, 400);
});

document.getElementById('goYoutube').addEventListener('click', () => {
    chrome.tabs.create({ url: 'https://www.youtube.com' });
});

window.addEventListener('resize', resizeCanvas);
