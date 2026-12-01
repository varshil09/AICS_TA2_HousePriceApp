/* Live 3D Monochrome Architectural Monolith Canvas (Zero-dependency 60fps 3D) */
(function () {
    const canvas = document.getElementById('bg3dCanvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let width = 0;
    let height = 0;
    let dpr = 1;
    let mouseX = 0;
    let mouseY = 0;
    let targetMouseX = 0;
    let targetMouseY = 0;

    function resize() {
        dpr = Math.min(window.devicePixelRatio || 1, 2);
        width = window.innerWidth;
        height = window.innerHeight;
        canvas.width = Math.floor(width * dpr);
        canvas.height = Math.floor(height * dpr);
        canvas.style.width = `${width}px`;
        canvas.style.height = `${height}px`;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    window.addEventListener('resize', resize);
    window.addEventListener('mousemove', function (e) {
        targetMouseX = (e.clientX / Math.max(1, width) - 0.5) * 2;
        targetMouseY = (e.clientY / Math.max(1, height) - 0.5) * 2;
    });
    resize();

    const NODE_COUNT = 64;
    const nodes = [];
    for (let i = 0; i < NODE_COUNT; i++) {
        nodes.push({
            x: (Math.random() - 0.5) * 920,
            y: (Math.random() - 0.5) * 620,
            z: (Math.random() - 0.5) * 720,
            vx: (Math.random() - 0.5) * 0.2,
            vy: (Math.random() - 0.5) * 0.2,
            vz: (Math.random() - 0.5) * 0.2,
            shade: i % 4 === 0 ? '#f5f5f5' : '#8c8c8c',
        });
    }

    const CUBE_VERTS = [
        [-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1],
        [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1],
    ];
    const CUBE_EDGES = [
        [0, 1], [1, 2], [2, 3], [3, 0],
        [4, 5], [5, 6], [6, 7], [7, 4],
        [0, 4], [1, 5], [2, 6], [3, 7],
    ];

    const monoliths = [
        { cx: -330, cy: -110, cz: 150, size: 70, hScale: 2.0, rotSpeed: 0.0024, angle: 0.4, color: 'rgba(255, 255, 255, 0.16)' },
        { cx: 340, cy: 120, cz: 90, size: 80, hScale: 1.65, rotSpeed: -0.002, angle: 1.2, color: 'rgba(212, 212, 212, 0.13)' },
        { cx: 10, cy: -210, cz: 260, size: 54, hScale: 2.2, rotSpeed: 0.0018, angle: 2.1, color: 'rgba(255, 255, 255, 0.11)' },
    ];

    let globalYaw = 0;

    function project(x, y, z) {
        const focal = 680;
        const depth = z + 820;
        if (depth <= 40) return null;
        const scale = focal / depth;
        return {
            sx: width / 2 + x * scale,
            sy: height / 2 + y * scale,
            scale,
        };
    }

    function rotatePoint(x, y, z, yaw, pitch) {
        const cosY = Math.cos(yaw);
        const sinY = Math.sin(yaw);
        const x1 = x * cosY - z * sinY;
        const z1 = x * sinY + z * cosY;

        const cosP = Math.cos(pitch);
        const sinP = Math.sin(pitch);
        const y2 = y * cosP - z1 * sinP;
        const z2 = y * sinP + z1 * cosP;
        return [x1, y2, z2];
    }

    function drawFloorGrid(yaw, pitch) {
        const cols = 10;
        const spacing = 115;
        const yFloor = 245;
        ctx.lineWidth = 1;
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.05)';

        for (let i = -cols; i <= cols; i++) {
            const p1 = rotatePoint(i * spacing, yFloor, -cols * spacing, yaw * 0.25, pitch * 0.25);
            const p2 = rotatePoint(i * spacing, yFloor, cols * spacing, yaw * 0.25, pitch * 0.25);
            const s1 = project(p1[0], p1[1], p1[2]);
            const s2 = project(p2[0], p2[1], p2[2]);
            if (s1 && s2) {
                ctx.beginPath();
                ctx.moveTo(s1.sx, s1.sy);
                ctx.lineTo(s2.sx, s2.sy);
                ctx.stroke();
            }

            const q1 = rotatePoint(-cols * spacing, yFloor, i * spacing, yaw * 0.25, pitch * 0.25);
            const q2 = rotatePoint(cols * spacing, yFloor, i * spacing, yaw * 0.25, pitch * 0.25);
            const t1 = project(q1[0], q1[1], q1[2]);
            const t2 = project(q2[0], q2[1], q2[2]);
            if (t1 && t2) {
                ctx.beginPath();
                ctx.moveTo(t1.sx, t1.sy);
                ctx.lineTo(t2.sx, t2.sy);
                ctx.stroke();
            }
        }
    }

    function drawMonolith(m, camYaw, camPitch) {
        m.angle += m.rotSpeed;
        const projected = [];

        for (let i = 0; i < CUBE_VERTS.length; i++) {
            const v = CUBE_VERTS[i];
            const lx = v[0] * m.size;
            const ly = v[1] * m.size * m.hScale;
            const lz = v[2] * m.size;
            const [rx, ry, rz] = rotatePoint(lx, ly, lz, m.angle, 0.3);
            const [wx, wy, wz] = rotatePoint(m.cx + rx, m.cy + ry, m.cz + rz, camYaw * 0.4, camPitch * 0.4);
            projected.push(project(wx, wy, wz));
        }

        ctx.strokeStyle = m.color;
        ctx.lineWidth = 1.1;
        for (let e = 0; e < CUBE_EDGES.length; e++) {
            const a = projected[CUBE_EDGES[e][0]];
            const b = projected[CUBE_EDGES[e][1]];
            if (!a || !b) continue;
            ctx.beginPath();
            ctx.moveTo(a.sx, a.sy);
            ctx.lineTo(b.sx, b.sy);
            ctx.stroke();
        }
    }

    function frame() {
        mouseX += (targetMouseX - mouseX) * 0.04;
        mouseY += (targetMouseY - mouseY) * 0.04;
        globalYaw += 0.0011;

        const camYaw = globalYaw + mouseX * 0.22;
        const camPitch = 0.14 + mouseY * 0.12;

        // Pure achromatic obsidian stone gradient
        const grad = ctx.createRadialGradient(
            width * 0.5, height * 0.2, 40,
            width * 0.5, height * 0.5, Math.max(width, height) * 0.85
        );
        grad.addColorStop(0, '#141414');
        grad.addColorStop(0.55, '#0a0a0a');
        grad.addColorStop(1, '#030303');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, width, height);

        drawFloorGrid(camYaw, camPitch);

        for (let m = 0; m < monoliths.length; m++) {
            drawMonolith(monoliths[m], camYaw, camPitch);
        }

        const projectedNodes = [];
        for (let i = 0; i < nodes.length; i++) {
            const n = nodes[i];
            n.x += n.vx;
            n.y += n.vy;
            n.z += n.vz;
            if (Math.abs(n.x) > 470) n.vx *= -1;
            if (Math.abs(n.y) > 320) n.vy *= -1;
            if (Math.abs(n.z) > 370) n.vz *= -1;

            const [rx, ry, rz] = rotatePoint(n.x, n.y, n.z, camYaw, camPitch);
            const p = project(rx, ry, rz);
            if (p) projectedNodes.push({ ...p, shade: n.shade });
        }

        for (let i = 0; i < projectedNodes.length; i++) {
            const a = projectedNodes[i];
            for (let j = i + 1; j < projectedNodes.length; j++) {
                const b = projectedNodes[j];
                const dx = a.sx - b.sx;
                const dy = a.sy - b.sy;
                const distSq = dx * dx + dy * dy;
                if (distSq < 18000) {
                    const alpha = (1 - distSq / 18000) * 0.16;
                    ctx.strokeStyle = `rgba(245, 245, 245, ${alpha.toFixed(3)})`;
                    ctx.lineWidth = 1;
                    ctx.beginPath();
                    ctx.moveTo(a.sx, a.sy);
                    ctx.lineTo(b.sx, b.sy);
                    ctx.stroke();
                }
            }
        }

        for (let i = 0; i < projectedNodes.length; i++) {
            const p = projectedNodes[i];
            const radius = Math.max(1.1, p.scale * 2.6);
            ctx.fillStyle = p.shade;
            ctx.globalAlpha = Math.min(0.75, Math.max(0.2, p.scale * 0.7));
            ctx.beginPath();
            ctx.arc(p.sx, p.sy, radius, 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.globalAlpha = 1;

        requestAnimationFrame(frame);
    }

    requestAnimationFrame(frame);
})();
