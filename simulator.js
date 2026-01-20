// SECCIÓN 500: Importación de Módulos de Three.js
// Carga de la librería THREE.js y el controlador OrbitControls para la navegación 3D.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

// SECCIÓN 501: Configuración Inicial y Referencias al DOM
// Referencias a elementos de la interfaz y variables globales para el estado de la simulación.
const statusText = document.getElementById('status-text');
const runBtn = document.getElementById('runSimulationBtn');
const clearBtn = document.getElementById('clearTrajectoryBtn');
const currentBlockText = document.getElementById('current-block-text');

// Función para actualizar el estado con historial
function updateStatus(text, isActive = true) {
    const line = document.createElement('div');
    line.className = `status-line ${isActive ? 'active' : 'completed'}`;
    line.textContent = text;
    
    // Marcar la línea anterior como completada si existe
    const previousActive = statusText.querySelector('.status-line.active');
    if (previousActive) {
        previousActive.classList.remove('active');
        previousActive.classList.add('completed');
    }
    
    statusText.appendChild(line);
    line.scrollIntoView({ behavior: 'smooth', block: 'end' });
}

let scene, camera, renderer, controls;
let tcpObject;
let trajectoryGroup;
let currentPosition = new THREE.Vector3(0, 0.2, 0);
// ✅ NUEVO: Almacenar también la orientación actual
let currentRotation = new THREE.Euler(0, Math.PI, 0); // Rotación inicial (Ry = 180°)
let isSimulating = false;
let isPaused = false;

// Variables para tooltips
let tooltipDiv, raycaster, mouse;

// SECCIÓN 501b: Estados de Entradas/Salidas
const ioState = {
    DI: [false, false, false, false, false, false, false, false], // DI[1-8]
    DO: [false, false, false, false, false, false, false, false], // DO[1-8]
    AI: [0, 0, 0, 0], // AI[1-4] en voltios (0-10V)
    AO: [0, 0, 0, 0]  // AO[1-4] en voltios (0-10V)
};

// ✅ FRAMES: Variables para gestionar sistemas de coordenadas
let activeFrame = null; // Frame actualmente activo (null = WORLD)
const definedFrames = {}; // Diccionario de frames definidos {nombre: {origin: Vector3, rotation: Euler, visualObject: Group}}

// SECCIÓN 502: Definición de Materiales para las Trayectorias
// Se definen colores distintos para cada tipo de movimiento para una fácil identificación visual.
const moveJMaterial = new THREE.LineBasicMaterial({ color: 0x0000ff }); // Azul continuo
const moveLMaterial = new THREE.LineBasicMaterial({ color: 0x00ff00 }); // Verde continuo
const moveCMaterial = new THREE.LineBasicMaterial({ color: 0xff00ff }); // Magenta

// SECCIÓN 503: Geometría y Material para los Puntos de Parada
// Esfera pequeña que se usará para marcar los puntos donde el robot se detiene.
const pointGeometry = new THREE.SphereGeometry(0.015, 16, 8);
const pointMaterial = new THREE.MeshBasicMaterial({ color: 0x000000 }); // Negro

// SECCIÓN 503b: Inicialización del Panel de I/O
function initIOPanel() {
    // Entradas Digitales (DI)
    for (let i = 1; i <= 8; i++) {
        const checkbox = document.getElementById(`di${i}`);
        if (checkbox) {
            checkbox.addEventListener('change', (e) => {
                ioState.DI[i - 1] = e.target.checked;
                console.log(`DI[${i}] = ${e.target.checked}`);
            });
        }
    }
    
    // Entradas Analógicas (AI)
    for (let i = 1; i <= 4; i++) {
        const slider = document.getElementById(`ai${i}`);
        const valueSpan = document.getElementById(`ai${i}-value`);
        if (slider && valueSpan) {
            slider.addEventListener('input', (e) => {
                const value = parseFloat(e.target.value);
                ioState.AI[i - 1] = value;
                valueSpan.textContent = `${value.toFixed(1)}V`;
                console.log(`AI[${i}] = ${value}V`);
            });
        }
    }
}

// Funciones para controlar las salidas desde el código
function setDO(pin, value) {
    if (pin >= 1 && pin <= 8) {
        ioState.DO[pin - 1] = value;
        const led = document.getElementById(`do${pin}`);
        if (led) {
            if (value) {
                led.classList.add('active');
            } else {
                led.classList.remove('active');
            }
        }
        console.log(`DO[${pin}] = ${value}`);
    }
}

function setAO(pin, value) {
    if (pin >= 1 && pin <= 4) {
        ioState.AO[pin - 1] = value;
        const fill = document.getElementById(`ao${pin}-fill`);
        const valueSpan = document.getElementById(`ao${pin}-value`);
        if (fill && valueSpan) {
            const percentage = (value / 10) * 100;
            fill.style.width = `${percentage}%`;
            valueSpan.textContent = `${value.toFixed(1)}V`;
        }
        console.log(`AO[${pin}] = ${value}V`);
    }
}

// Función para resetear todas las entradas/salidas a su estado de reposo
function resetIO() {
    // Resetear salidas digitales
    for (let i = 1; i <= 8; i++) {
        setDO(i, false);
    }
    
    // Resetear salidas analógicas
    for (let i = 1; i <= 4; i++) {
        setAO(i, 0);
    }
    
    // Resetear entradas digitales (deshabilitar checkboxes)
    for (let i = 1; i <= 8; i++) {
        const checkbox = document.getElementById(`di${i}`);
        if (checkbox) {
            checkbox.checked = false;
            ioState.DI[i - 1] = false;
        }
    }
    
    // Resetear entradas analógicas (sliders a 0)
    for (let i = 1; i <= 4; i++) {
        const slider = document.getElementById(`ai${i}`);
        const valueSpan = document.getElementById(`ai${i}-value`);
        if (slider && valueSpan) {
            slider.value = 0;
            ioState.AI[i - 1] = 0;
            valueSpan.textContent = '0.0V';
        }
    }
}

function getDI(pin) {
    if (pin >= 1 && pin <= 8) {
        return ioState.DI[pin - 1];
    }
    return false;
}

function getAI(pin) {
    if (pin >= 1 && pin <= 4) {
        return ioState.AI[pin - 1];
    }
    return 0;
}

// SECCIÓN 504: Inicialización de la Escena 3D
// Crea la escena, cámara, renderer, luces, suelo, grid, y los objetos iniciales.
function init3D() {
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0xf0f0f0);
    scene.fog = new THREE.Fog(0xf0f0f0, 10, 50);
    camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.1, 1000);
    camera.position.set(1.5, 1, 1.5);
    renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setPixelRatio(window.devicePixelRatio);
    document.getElementById('webgl-container').appendChild(renderer.domElement);
    const hemiLight = new THREE.HemisphereLight(0xffffff, 0x888888, 1.5);
    scene.add(hemiLight);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(5, 5), new THREE.MeshLambertMaterial({ color: 0xcccccc }));
    ground.rotation.x = -Math.PI / 2;
    scene.add(ground);
    const gridHelper = new THREE.GridHelper(5, 10, 0x888888, 0xbbbbbb);
    scene.add(gridHelper);
    controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0.5, 0.2, 0);
    controls.update();
    
    // ✅ NUEVO: Grupo TCP con AxesHelper + Cono direccional
    tcpObject = new THREE.Group();
    
    // Ejes X, Y, Z
    const axes = new THREE.AxesHelper(0.1);
    tcpObject.add(axes);
    
    // ✅ Cono en la punta del eje X (rojo)
    const coneGeometryX = new THREE.ConeGeometry(0.01, 0.08, 8);
    const coneMaterialX = new THREE.MeshBasicMaterial({ color: 0xff0000 });
    const coneX = new THREE.Mesh(coneGeometryX, coneMaterialX);
    coneX.position.x = 0.14; // Punta del eje X (100mm) + mitad del cono (40mm)
    coneX.rotation.z = -Math.PI / 2; // Rotar para que la punta apunte hacia +X
    tcpObject.add(coneX);
    
    // ✅ Cono en la punta del eje Y (verde)
    const coneGeometryY = new THREE.ConeGeometry(0.01, 0.08, 8);
    const coneMaterialY = new THREE.MeshBasicMaterial({ color: 0x00ff00 });
    const coneY = new THREE.Mesh(coneGeometryY, coneMaterialY);
    coneY.position.y = 0.14; // Punta del eje Y (100mm) + mitad del cono (40mm)
    coneY.rotation.x = 0; // Sin rotación, apunta naturalmente en +Y
    tcpObject.add(coneY);
    
    // ✅ Cono en la punta del eje Z (azul)
    const coneGeometryZ = new THREE.ConeGeometry(0.01, 0.08, 8);
    const coneMaterialZ = new THREE.MeshBasicMaterial({ color: 0x0000ff });
    const coneZ = new THREE.Mesh(coneGeometryZ, coneMaterialZ);
    coneZ.position.z = 0.14; // Punta del eje Z (100mm) + mitad del cono (40mm)
    coneZ.rotation.x = Math.PI / 2; // Rotar para que la punta apunte hacia +Z
    tcpObject.add(coneZ);
    
    tcpObject.position.copy(currentPosition);
    tcpObject.rotation.copy(currentRotation);
    scene.add(tcpObject);
    
    trajectoryGroup = new THREE.Group();
    scene.add(trajectoryGroup);
    
    // Inicializar tooltips
    initTooltips();
    
    statusText.textContent = "Listo para simular trayectoria.";
    animate();
}
// SECCIÓN 504b: Sistema de Tooltips para Puntos
function initTooltips() {
    raycaster = new THREE.Raycaster();
    mouse = new THREE.Vector2();
    
    tooltipDiv = document.createElement('div');
    tooltipDiv.style.position = 'absolute';
    tooltipDiv.style.display = 'none';
    tooltipDiv.style.background = 'rgba(0,0,0,0.8)';
    tooltipDiv.style.color = 'white';
    tooltipDiv.style.padding = '5px 10px';
    tooltipDiv.style.borderRadius = '3px';
    tooltipDiv.style.fontSize = '12px';
    tooltipDiv.style.pointerEvents = 'none';
    tooltipDiv.style.zIndex = '10000';
    document.body.appendChild(tooltipDiv);
    
    document.getElementById('webgl-container').addEventListener('mousemove', (event) => {
        const rect = renderer.domElement.getBoundingClientRect();
        mouse.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
        mouse.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
        
        raycaster.setFromCamera(mouse, camera);
        const intersects = raycaster.intersectObjects(trajectoryGroup.children.filter(c => c.geometry === pointGeometry));
        
        if (intersects.length > 0 && intersects[0].object.userData.pointName) {
            tooltipDiv.textContent = intersects[0].object.userData.pointName;
            tooltipDiv.style.display = 'block';
            tooltipDiv.style.left = (event.clientX + 10) + 'px';
            tooltipDiv.style.top = (event.clientY + 10) + 'px';
        } else {
            tooltipDiv.style.display = 'none';
        }
    });
}

// SECCIÓN 505: Bucle de Animación (Render Loop)
// Se ejecuta en cada frame para actualizar los controles y renderizar la escena.
function animate() {
    requestAnimationFrame(animate);
    controls.update();
    renderer.render(scene, camera);
}

// SECCIÓN 506: Animación del Movimiento del TCP
// ✅ ACTUALIZADO: Ahora anima posición Y rotación, y respeta la pausa
function animateTCPMove(targetPosition, targetRotation, duration) {
    return new Promise(resolve => {
        const startPosition = tcpObject.position.clone();
        const startRotation = tcpObject.rotation.clone();
        const startTime = performance.now();
        let pausedTime = 0;
        let pauseStartTime = null;
        
        function animationLoop(currentTime) {
            // Manejar pausa
            if (isPaused) {
                if (!pauseStartTime) {
                    pauseStartTime = currentTime;
                }
                requestAnimationFrame(animationLoop);
                return;
            } else if (pauseStartTime) {
                pausedTime += currentTime - pauseStartTime;
                pauseStartTime = null;
            }
            
            const elapsedTime = currentTime - startTime - pausedTime;
            let progress = duration > 0 ? Math.min(elapsedTime / duration, 1) : 1;
            
            // Interpolar posición
            tcpObject.position.lerpVectors(startPosition, targetPosition, progress);
            
            // ✅ NUEVO: Interpolar rotación (Euler)
            tcpObject.rotation.x = THREE.MathUtils.lerp(startRotation.x, targetRotation.x, progress);
            tcpObject.rotation.y = THREE.MathUtils.lerp(startRotation.y, targetRotation.y, progress);
            tcpObject.rotation.z = THREE.MathUtils.lerp(startRotation.z, targetRotation.z, progress);
            
            if (progress < 1 && isSimulating) {
                requestAnimationFrame(animationLoop);
            } else {
                tcpObject.position.copy(targetPosition);
                tcpObject.rotation.copy(targetRotation);
                currentPosition.copy(targetPosition);
                currentRotation.copy(targetRotation);
                resolve();
            }
        }
        requestAnimationFrame(animationLoop);
    });
}

// SECCIÓN 507: Dibujo de Líneas de Trayectoria
// Añade un segmento de línea a la escena para visualizar el recorrido del robot.
function drawTrajectoryLine(startPoint, endPoint, material) {
    if (startPoint.distanceToSquared(endPoint) < 0.000001) { return; }
    const points = [startPoint.clone(), endPoint.clone()];
    const geometry = new THREE.BufferGeometry().setFromPoints(points);
    const line = new THREE.Line(geometry, material);
    // Ya no necesitamos 'computeLineDistances' porque todos los materiales son LineBasicMaterial
    trajectoryGroup.add(line);
}

// SECCIÓN 508: Marcado de Puntos de Detención
// Crea y añade una esfera negra para marcar un punto de detención en la trayectoria.
function markPoint(position, name = null) {
    const pointMesh = new THREE.Mesh(pointGeometry, pointMaterial);
    pointMesh.position.copy(position);
    // Guardar nombre del punto para tooltip
    if (name) {
        pointMesh.userData.pointName = name;
    }
    trajectoryGroup.add(pointMesh);
}

// SECCIÓN 508bis: Transformación de Coordenadas con Frames
// Aplica la transformación del frame activo a una posición y rotación
function applyFrameTransform(localPos, localRot) {
    if (!activeFrame) {
        // Sin frame activo, devolver coordenadas directamente
        return { position: localPos.clone(), rotation: localRot.clone() };
    }
    
    const frameData = definedFrames[activeFrame];
    if (!frameData) {
        console.warn(`Frame '${activeFrame}' no definido, usando WORLD`);
        return { position: localPos.clone(), rotation: localRot.clone() };
    }
    
    // Crear matriz de transformación del frame
    const frameMatrix = new THREE.Matrix4();
    frameMatrix.makeRotationFromEuler(frameData.rotation);
    frameMatrix.setPosition(frameData.origin);
    
    // Transformar posición local a coordenadas globales
    const globalPos = localPos.clone().applyMatrix4(frameMatrix);
    
    // Combinar rotaciones (frame + local)
    const globalRot = new THREE.Euler();
    const frameQuat = new THREE.Quaternion().setFromEuler(frameData.rotation);
    const localQuat = new THREE.Quaternion().setFromEuler(localRot);
    const combinedQuat = frameQuat.multiply(localQuat);
    globalRot.setFromQuaternion(combinedQuat);
    
    return { position: globalPos, rotation: globalRot };
}

// SECCIÓN 508ter: Crear Visualización de Frame
// Crea un objeto 3D que representa un sistema de coordenadas (frame)
function createFrameVisualization(frameName, origin, rotation) {
    const frameGroup = new THREE.Group();
    
    // Ejes de coordenadas más grandes y visibles
    const axes = new THREE.AxesHelper(0.15); // 150mm
    frameGroup.add(axes);
    
    // ✅ Conos en las puntas de los ejes del frame
    // Cono en la punta del eje X (rojo)
    const coneGeometryX = new THREE.ConeGeometry(0.015, 0.12, 8);
    const coneMaterialX = new THREE.MeshBasicMaterial({ color: 0xff0000 });
    const coneX = new THREE.Mesh(coneGeometryX, coneMaterialX);
    coneX.position.x = 0.21; // Punta del eje X (150mm) + mitad del cono (60mm)
    coneX.rotation.z = -Math.PI / 2; // Rotar para que la punta apunte hacia +X
    frameGroup.add(coneX);
    
    // Cono en la punta del eje Y (verde)
    const coneGeometryY = new THREE.ConeGeometry(0.015, 0.12, 8);
    const coneMaterialY = new THREE.MeshBasicMaterial({ color: 0x00ff00 });
    const coneY = new THREE.Mesh(coneGeometryY, coneMaterialY);
    coneY.position.y = 0.21; // Punta del eje Y (150mm) + mitad del cono (60mm)
    coneY.rotation.x = 0; // Sin rotación, apunta naturalmente en +Y
    frameGroup.add(coneY);
    
    // Cono en la punta del eje Z (azul)
    const coneGeometryZ = new THREE.ConeGeometry(0.015, 0.12, 8);
    const coneMaterialZ = new THREE.MeshBasicMaterial({ color: 0x0000ff });
    const coneZ = new THREE.Mesh(coneGeometryZ, coneMaterialZ);
    coneZ.position.z = 0.21; // Punta del eje Z (150mm) + mitad del cono (60mm)
    coneZ.rotation.x = Math.PI / 2; // Rotar para que la punta apunte hacia +Z
    frameGroup.add(coneZ);
    
    // Etiqueta de texto (simulada con un pequeño plano)
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 64;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 256, 64);
    ctx.fillStyle = '#000000';
    ctx.font = 'bold 32px Arial';
    ctx.fillText(frameName, 10, 40);
    
    const texture = new THREE.CanvasTexture(canvas);
    const labelMaterial = new THREE.MeshBasicMaterial({ 
        map: texture, 
        transparent: true,
        side: THREE.DoubleSide
    });
    const labelGeometry = new THREE.PlaneGeometry(0.08, 0.02);
    const label = new THREE.Mesh(labelGeometry, labelMaterial);
    label.position.set(0, 0.18, 0); // Encima de los ejes
    frameGroup.add(label);
    
    // Posicionar y rotar el frame
    frameGroup.position.copy(origin);
    frameGroup.rotation.copy(rotation);
    
    return frameGroup;
}

// SECCIÓN 509: Limpieza de la Trayectoria y Reseteo del Simulador
// Elimina todos los objetos de la trayectoria, resetea la posición del TCP y limpia el historial.
function clearTrajectory() {
    while(trajectoryGroup.children.length > 0){
        const object = trajectoryGroup.children[0];
        if (object.geometry && object.geometry !== pointGeometry) {
             object.geometry.dispose();
        }
        trajectoryGroup.remove(object);
    }
    currentPosition.set(0, 0.2, 0);
    // ✅ NUEVO: Resetear rotación también
    currentRotation.set(0, Math.PI, 0); // Ry = 180°
    tcpObject.position.copy(currentPosition);
    tcpObject.rotation.copy(currentRotation);
    
    // ✅ FRAMES: Limpiar frames definidos y resetear al frame WORLD
    Object.keys(definedFrames).forEach(frameName => {
        if (definedFrames[frameName].visualObject) {
            scene.remove(definedFrames[frameName].visualObject);
        }
    });
    Object.keys(definedFrames).forEach(key => delete definedFrames[key]);
    activeFrame = null;
    
    // Resetear todas las entradas/salidas
    resetIO();
    
    statusText.innerHTML = '';
    updateStatus("Trayectoria limpiada.");
    currentBlockText.textContent = "-";
}

// Función auxiliar para mover el TCP a una posición (usado en paletizado)
async function moveToPosition(targetPos, material, numSegments = 10) {
    if (!isSimulating) return;
    
    const startPoint = currentPosition.clone();
    const curve = new THREE.LineCurve3(startPoint, targetPos);
    const points = curve.getPoints(numSegments);
    
    for (let i = 1; i < points.length; i++) {
        if (!isSimulating) break;
        await animateTCPMove(points[i], currentRotation, 80);
        if (i === 1) drawTrajectoryLine(startPoint, currentPosition, material);
    }
    
    if (isSimulating) {
        tcpObject.position.copy(targetPos);
        currentPosition.copy(targetPos);
        markPoint(currentPosition);
    }
}

// SECCIÓN 510: Ejecución Principal de la Simulación del Programa
// Lee el programa desde localStorage y ejecuta cada bloque en secuencia.
async function runProgramSimulation() {
    if (isSimulating) { return; }
    
    // ✅ SIEMPRE leer desde localStorage (puede haber sido actualizado)
    const programJSON = localStorage.getItem('robotProgramForSimulation');
    
    if (!programJSON || programJSON === '[]') {
        updateStatus("⚠️ No hay programa cargado. Añade bloques en la interfaz principal.");
        return;
    }
    
    let program;
    try {
        program = JSON.parse(programJSON);
    } catch (error) {
        updateStatus("❌ Error al leer el programa. Intenta generar el código de nuevo.");
        console.error("Error parsing program:", error);
        return;
    }
    
    if (!program || program.length === 0) {
        updateStatus("⚠️ El programa está vacío. Añade bloques en la interfaz principal.");
        return;
    }
    
    // ✅ Mostrar feedback de que se cargó el programa
    updateStatus(`✅ Programa recargado: ${program.length} bloque(s). Iniciando simulación...`);
    await new Promise(resolve => setTimeout(resolve, 800));
    
    isSimulating = true; isPaused = false;
    runBtn.disabled = true; pauseBtn.disabled = false; pauseBtn.textContent = '2. Pausar'; clearBtn.disabled = true;
    currentBlockText.textContent = "Iniciando...";
    resetIO(); // Resetear I/O antes de iniciar simulación
    clearTrajectory();
    markPoint(currentPosition, 'HOME'); // Marcar el punto inicial
    updateStatus("Ejecutando trayectoria...");
    
    for (const block of program) {
        while (isPaused && isSimulating) {
            await new Promise(resolve => setTimeout(resolve, 100));
        }
        if (!isSimulating) break;
        await executeBlock(block);
        if (!isSimulating) break;
    }
    
    updateStatus(isSimulating ? "✅ Simulación completada." : "⚠️ Simulación cancelada.", false);
    currentBlockText.textContent = isSimulating ? "FIN" : "CANCELADO";
    isSimulating = false; isPaused = false;
    runBtn.disabled = false; pauseBtn.disabled = true; clearBtn.disabled = false;
}

// SECCIÓN 511: Ejecución de un Bloque Individual del Programa
// Interpreta y simula un único bloque (movimiento, espera, IO, etc.).
async function executeBlock(block) {
    // Construir información del bloque para mostrar
    let blockInfo = `Tipo: ${block.type}`;
    
    // Añadir información específica según el tipo
    if (block.type === 'move_block' || block.type === 'move_linear_block') {
        blockInfo += ` → (X:${block.x ?? 0}, Y:${block.y ?? 0}, Z:${block.z ?? 0})`;
    } else if (block.type === 'move_circular_block') {
        blockInfo += ` → Vía(${block.via_x ?? 0},${block.via_y ?? 0},${block.via_z ?? 0}) Fin(${block.end_x ?? 0},${block.end_y ?? 0},${block.end_z ?? 0})`;
    } else if (block.type === 'wait_block') {
        blockInfo += ` (${block.time ?? 1}s)`;
    } else if (block.type === 'set_do') {
        blockInfo += ` (Pin:${block.pin} Estado:${block.state == 1 ? 'ON' : 'OFF'})`;
    }
    // ✅ NUEVO: Mostrar info de poses/puntos
    else if (block.type === 'use_pose' && block.poseName) {
        blockInfo += ` → Pose: ${block.poseName} (X:${block.x ?? 0}, Y:${block.y ?? 0}, Z:${block.z ?? 0})`;
    } else if (block.type === 'use_point' && block.pointName) {
        blockInfo += ` → Punto: ${block.pointName} (X:${block.x ?? 0}, Y:${block.y ?? 0}, Z:${block.z ?? 0})`;
    } else if (block.type === 'define_pose' && block.name) {
        blockInfo += ` → Definir: ${block.name}`;
    } else if (block.type === 'define_point' && block.name) {
        blockInfo += ` → Definir: ${block.name}`;
    } else if (block.type === 'palletize_block') {
        const rows = block.rows ?? 3;
        const cols = block.cols ?? 4;
        const layers = block.layers ?? 2;
        blockInfo += ` → Paletizado ${rows}×${cols}×${layers} (${rows*cols*layers} posiciones)`;
    }
    
    // ✅ FRAMES: Añadir indicador de frame activo en el blockInfo
    if (activeFrame) {
        blockInfo += ` [Frame: ${activeFrame}]`;
    }
    
    currentBlockText.textContent = blockInfo;
    
    const previousPosition = currentPosition.clone(); 

    // Procesar el bloque
    switch (block.type) {
        
    case 'use_pose':
    case 'use_point':
    case 'move_block':
    case 'move_linear_block':
            { 
                if (block.x === undefined || block.y === undefined || block.z === undefined) {
                    updateStatus(`⚠️ Bloque ${block.type} sin coordenadas (pose/punto no definido).`);
                    await new Promise(resolve => setTimeout(resolve, 500));
                    break;
                }
                
                const isLinearMove = block.type === 'move_linear_block' || 
                                   block.type === 'use_pose' || 
                                   block.type === 'use_point';
                
                updateStatus(`Moviendo TCP a (X:${block.x ?? 0}, Y:${block.y ?? 0}, Z:${block.z ?? 0})...`);
                
                const startPoint = previousPosition.clone();
                
                // Posición y rotación locales (relativas al frame activo)
                const localPos = new THREE.Vector3(
                    (block.x ?? 0) / 1000,
                    (block.z ?? 0) / 1000,
                    -(block.y ?? 0) / 1000
                );
                const localRot = new THREE.Euler(
                    (block.rx ?? 0) * Math.PI / 180,
                    ((block.ry ?? 180) - 90) * Math.PI / 180,
                    (block.rz ?? 0) * Math.PI / 180
                );
                
                // ✅ FRAMES: Aplicar transformación del frame activo
                const transformed = applyFrameTransform(localPos, localRot);
                const targetPos = transformed.position;
                const targetRot = transformed.rotation;
                
                const lineMaterial = isLinearMove ? moveLMaterial : moveJMaterial;

                const numSegments = 15;
                const totalDuration = 1000;
                const segmentDuration = totalDuration / numSegments;
                
                let curve;
                if (isLinearMove) {
                    curve = new THREE.LineCurve3(startPoint, targetPos);
                } else {
                    const midPoint = new THREE.Vector3().lerpVectors(startPoint, targetPos, 0.5);
                    midPoint.y += startPoint.distanceTo(targetPos) * 0.25; 
                    curve = new THREE.QuadraticBezierCurve3(startPoint, midPoint, targetPos);
                }
                
                const pointsOnCurve = curve.getPoints(numSegments);
                
                let segmentStartPoint = startPoint;
                
                for (let i = 1; i < pointsOnCurve.length; i++) {
                    if (!isSimulating) break;
                    
                    const segmentEndPoint = pointsOnCurve[i];
                    // ✅ ACTUALIZADO: Pasar también la rotación
                    await animateTCPMove(segmentEndPoint, targetRot, segmentDuration);
                    drawTrajectoryLine(segmentStartPoint, currentPosition, lineMaterial);
                    segmentStartPoint.copy(currentPosition);
                }

                if (isSimulating) {
                    tcpObject.position.copy(targetPos);
                    tcpObject.rotation.copy(targetRot);
                    currentPosition.copy(targetPos);
                    currentRotation.copy(targetRot);
                    const pointName = block.sourceName || block.pointName || block.poseName;
                    markPoint(currentPosition, pointName);
                }
            }
            break;
        
       // ✅ NUEVO: Ignorar bloques de definición (no generan movimiento)
       case 'define_pose':
       case 'define_point':
           updateStatus(`📍 Definición: ${block.name || 'sin nombre'}`);
           await new Promise(resolve => setTimeout(resolve, 200)); // Pausa breve
           break;
       
       // ✅ FRAMES: Definir un nuevo frame
       case 'define_frame':
           {
               const frameName = block.name || 'frame_sin_nombre';
               const origin = new THREE.Vector3(
                   (block.x ?? 0) / 1000,
                   (block.z ?? 0) / 1000,
                   -(block.y ?? 0) / 1000
               );
               const rotation = new THREE.Euler(
                   (block.rx ?? 0) * Math.PI / 180,
                   ((block.ry ?? 0) - 90) * Math.PI / 180,
                   (block.rz ?? 0) * Math.PI / 180
               );
               
               // Crear visualización del frame
               const frameVisual = createFrameVisualization(frameName, origin, rotation);
               scene.add(frameVisual);
               
               // Guardar frame
               definedFrames[frameName] = {
                   origin: origin,
                   rotation: rotation,
                   visualObject: frameVisual
               };
               
               updateStatus(`🔷 Frame definido: ${frameName} en (${block.x ?? 0}, ${block.y ?? 0}, ${block.z ?? 0})`);
               await new Promise(resolve => setTimeout(resolve, 300));
           }
           break;
       
       // ✅ FRAMES: Activar/usar un frame
       case 'use_frame':
           {
               const frameName = block.frameName || 'WORLD';
               
               if (frameName === 'WORLD') {
                   activeFrame = null;
                   updateStatus(`🌍 Frame activo: WORLD (coordenadas absolutas)`);
               } else if (definedFrames[frameName]) {
                   activeFrame = frameName;
                   updateStatus(`🔷 Frame activo: ${frameName}`);
               } else {
                   updateStatus(`⚠️ Frame '${frameName}' no definido, usando WORLD`);
                   activeFrame = null;
               }
               
               await new Promise(resolve => setTimeout(resolve, 300));
           }
           break;
        
       // SECCIÓN 513: Simulación de Espera (Wait)
       case 'wait_block':
            const time = block.time || 1;
            updateStatus(`Esperando ${time} segundo(s)...`);
            await new Promise(resolve => setTimeout(resolve, time * 1000));
            break;

       // SECCIÓN 514: Simulación de Bloques de Entrada/Salida (IO)
       // Simula una operación de E/S con una breve espera para visualización.
       case 'set_do_block':
           {
               const pin = block.pin ?? 1;
               const value = block.value ?? true;
               setDO(pin, value);
               updateStatus(`✅ SET DO[${pin}] = ${value ? 'ON' : 'OFF'}`);
               await new Promise(resolve => setTimeout(resolve, 300));
           }
           break;
       
       case 'wait_di_block':
           {
               const pin = block.pin ?? 1;
               const expectedValue = block.value ?? true;
               updateStatus(`⏳ Esperando DI[${pin}] = ${expectedValue ? 'ON' : 'OFF'}...`);
               
               // Esperar hasta que la entrada tenga el valor esperado
               while (isSimulating && getDI(pin) !== expectedValue) {
                   await new Promise(resolve => setTimeout(resolve, 100));
               }
               
               if (isSimulating) {
                   updateStatus(`✅ DI[${pin}] alcanzó ${expectedValue ? 'ON' : 'OFF'}`);
               }
           }
           break;
       
       case 'set_ao_block':
           {
               const pin = block.pin ?? 1;
               const value = block.value ?? 0;
               setAO(pin, value);
               updateStatus(`✅ SET AO[${pin}] = ${value.toFixed(1)}V`);
               await new Promise(resolve => setTimeout(resolve, 300));
           }
           break;
       
       case 'wait_ai_block':
           {
               const pin = block.pin ?? 1;
               const threshold = block.threshold ?? 5;
               const condition = block.condition ?? 'greater'; // 'greater', 'less', 'equal'
               updateStatus(`⏳ Esperando AI[${pin}] ${condition === 'greater' ? '>' : condition === 'less' ? '<' : '='} ${threshold}V...`);
               
               // Esperar hasta que la entrada analógica cumpla la condición
               while (isSimulating) {
                   const currentValue = getAI(pin);
                   let conditionMet = false;
                   
                   if (condition === 'greater') conditionMet = currentValue > threshold;
                   else if (condition === 'less') conditionMet = currentValue < threshold;
                   else conditionMet = Math.abs(currentValue - threshold) < 0.1;
                   
                   if (conditionMet) break;
                   await new Promise(resolve => setTimeout(resolve, 100));
               }
               
               if (isSimulating) {
                   updateStatus(`✅ AI[${pin}] cumplió condición: ${getAI(pin).toFixed(1)}V`);
               }
           }
           break;
       
       // SECCIÓN 515bis: Simulación de Paletizado Completo (Pick & Place)
       case 'palletize_block':
           {
               const pickPos = block.pick_pos || { x: 500, y: 0, z: 100 };
               const palletOrigin = block.pallet_origin || { x: 0, y: 300, z: 0 };
               const homePos = block.home_pos || null;
               
               const pickApproach = block.pick_approach_height ?? 50;
               const placeApproach = block.place_approach_height ?? 50;
               const gripperPin = block.gripper_pin ?? 1;
               const pickWait = block.pick_wait_time ?? 0.5;
               const placeWait = block.place_wait_time ?? 0.3;
               
               const rows = block.rows ?? 3;
               const cols = block.cols ?? 4;
               const layers = block.layers ?? 2;
               const boxX = block.box_x ?? 100;
               const boxY = block.box_y ?? 100;
               const spacingX = block.spacing_x ?? 10;
               const spacingY = block.spacing_y ?? 10;
               const layerHeight = block.layer_height ?? 60;
               
               updateStatus(`🔄 Paletizado Completo: ${rows}×${cols}×${layers} = ${rows*cols*layers} ciclos Pick & Place`);
               await new Promise(resolve => setTimeout(resolve, 500));
               
               let cycleNum = 1;
               for (let layer = 0; layer < layers; layer++) {
                   for (let row = 0; row < rows; row++) {
                       for (let col = 0; col < cols; col++) {
                           if (!isSimulating) break;
                           
                           updateStatus(`🔄 Ciclo ${cycleNum}/${rows*cols*layers} [Capa ${layer+1}, Fila ${row+1}, Col ${col+1}]`);
                           
                           // 1. Ir a HOME (si está definido)
                           if (homePos) {
                               const homeTarget = new THREE.Vector3(
                                   (homePos.x ?? 0) / 1000,
                                   (homePos.z ?? 0) / 1000,
                                   -(homePos.y ?? 0) / 1000
                               );
                               updateStatus(`🏠 HOME`);
                               await moveToPosition(homeTarget, moveJMaterial, 8);
                           }
                           
                           // 2. PICK - Aproximación
                           const pickApproachPos = new THREE.Vector3(
                               (pickPos.x ?? 0) / 1000,
                               ((pickPos.z ?? 0) + pickApproach) / 1000,
                               -(pickPos.y ?? 0) / 1000
                           );
                           updateStatus(`⬇️ PICK Aproximación (${pickPos.x}, ${pickPos.y}, ${(pickPos.z ?? 0) + pickApproach})`);
                           await moveToPosition(pickApproachPos, moveLMaterial, 10);
                           
                           // 3. PICK - Descenso
                           const pickTarget = new THREE.Vector3(
                               (pickPos.x ?? 0) / 1000,
                               (pickPos.z ?? 0) / 1000,
                               -(pickPos.y ?? 0) / 1000
                           );
                           updateStatus(`⬇️ PICK Descenso (${pickPos.x}, ${pickPos.y}, ${pickPos.z})`);
                           await moveToPosition(pickTarget, moveLMaterial, 12);
                           
                           // 4. PICK - Cerrar pinza
                           setDO(gripperPin, true);
                           updateStatus(`✋ Cerrar Gripper DO[${gripperPin}]`);
                           await new Promise(resolve => setTimeout(resolve, pickWait * 1000));
                           
                           // 5. PICK - Levantar
                           updateStatus(`⬆️ PICK Levantar`);
                           await moveToPosition(pickApproachPos, moveLMaterial, 10);
                           
                           // 6. PLACE - Calcular posición
                           const placeX = (palletOrigin.x ?? 0) + col * (boxX + spacingX);
                           const placeY = (palletOrigin.y ?? 0) + row * (boxY + spacingY);
                           const placeZ = (palletOrigin.z ?? 0) + layer * layerHeight;
                           
                           // 7. PLACE - Aproximación
                           const placeApproachPos = new THREE.Vector3(
                               placeX / 1000,
                               (placeZ + placeApproach) / 1000,
                               -placeY / 1000
                           );
                           updateStatus(`➡️ PLACE Aproximación [${col+1},${row+1}] (${placeX.toFixed(0)}, ${placeY.toFixed(0)}, ${(placeZ + placeApproach).toFixed(0)})`);
                           await moveToPosition(placeApproachPos, moveJMaterial, 10);
                           
                           // 8. PLACE - Descenso
                           const placeTarget = new THREE.Vector3(
                               placeX / 1000,
                               placeZ / 1000,
                               -placeY / 1000
                           );
                           updateStatus(`⬇️ PLACE Descenso (${placeX.toFixed(0)}, ${placeY.toFixed(0)}, ${placeZ.toFixed(0)})`);
                           await moveToPosition(placeTarget, moveLMaterial, 12);
                           
                           // 9. PLACE - Abrir pinza
                           setDO(gripperPin, false);
                           updateStatus(`🖐️ Abrir Gripper DO[${gripperPin}]`);
                           await new Promise(resolve => setTimeout(resolve, placeWait * 1000));
                           
                           // 10. PLACE - Levantar
                           updateStatus(`⬆️ PLACE Levantar`);
                           await moveToPosition(placeApproachPos, moveLMaterial, 10);
                           
                           updateStatus(`✅ Ciclo ${cycleNum} completado`);
                           cycleNum++;
                       }
                       if (!isSimulating) break;
                   }
                   if (!isSimulating) break;
               }
               
               updateStatus(`🎉 Paletizado Completo Finalizado: ${cycleNum-1} ciclos`);
           }
           break;

       // SECCIÓN 515: Simulación de Movimiento Circular (MoveC)
       // Calcula una curva cuadrática usando un punto intermedio y la recorre en segmentos.
       case 'move_circular_block':
           updateStatus(`Mover Circular...`);
             
             const startPointC = previousPosition.clone();
             
             // Posiciones locales (relativas al frame)
             const viaLocal = new THREE.Vector3(
                 (block.via_x ?? 0) / 1000, (block.via_z ?? 0) / 1000, -(block.via_y ?? 0) / 1000
             );
             const endLocal = new THREE.Vector3(
                 (block.end_x ?? 0) / 1000, (block.end_z ?? 0) / 1000, -(block.end_y ?? 0) / 1000
             );
             const endRotLocal = new THREE.Euler(
                 (block.end_rx ?? 0) * Math.PI / 180,
                 ((block.end_ry ?? 180) - 90) * Math.PI / 180,
                 (block.end_rz ?? 0) * Math.PI / 180
             );
             
             // ✅ FRAMES: Aplicar transformación del frame activo
             const viaTransformed = applyFrameTransform(viaLocal, new THREE.Euler(0, 0, 0));
             const endTransformed = applyFrameTransform(endLocal, endRotLocal);
             const viaPos = viaTransformed.position;
             const endPosC = endTransformed.position;
             const endRotC = endTransformed.rotation;

             if (isNaN(viaPos.x) || isNaN(viaPos.y) || isNaN(viaPos.z) ||
                 isNaN(endPosC.x) || isNaN(endPosC.y) || isNaN(endPosC.z)) {
                 statusText.textContent = "Error en datos de MoveC.";
                 isSimulating = false;
                 break;
             }

             const numSegmentsC = 30;
             const curveC = new THREE.QuadraticBezierCurve3(startPointC, viaPos, endPosC);
             const pointsOnCurveC = curveC.getPoints(numSegmentsC); 
             const totalArcLength = curveC.getLength();
             const speedMs = block.speed ? (block.speed / 1000) : 0.1;
             const moveDuration = (speedMs > 0 && totalArcLength > 0) ? (totalArcLength / speedMs) * 1000 : 2000;
             const segmentDurationC = moveDuration / numSegmentsC;

             updateStatus(`Moviendo en arco (${numSegmentsC} segmentos)...`);
             
             let segmentStartPointC = startPointC;
             
             for (let i = 1; i < pointsOnCurveC.length; i++) {
                 if (!isSimulating) break;
                 const segmentEndPointC = pointsOnCurveC[i];
                 // ✅ ACTUALIZADO: Pasar rotación
                 await animateTCPMove(segmentEndPointC, endRotC, segmentDurationC);
                 drawTrajectoryLine(segmentStartPointC, currentPosition, moveCMaterial); 
                 segmentStartPointC.copy(currentPosition); 
             }
             
             if (isSimulating) {
                 tcpObject.position.copy(endPosC);
                 tcpObject.rotation.copy(endRotC);
                 currentPosition.copy(endPosC);
                 currentRotation.copy(endRotC);
                 markPoint(currentPosition);
             }
             break;
        
       // SECCIÓN 516: Manejo de Bloques no Reconocidos
       // Gestiona los tipos de bloque que no tienen una simulación visual implementada.
       default:
           updateStatus(`Bloque '${block.type}' no simulado.`);
           await new Promise(resolve => setTimeout(resolve, 100));
           break;
    }
}

// SECCIÓN 517: Inicialización y Manejo de Eventos Globales
// Asigna los listeners a los botones y maneja el redimensionamiento de la ventana.
const pauseBtn = document.getElementById('pauseSimulationBtn');

runBtn.addEventListener('click', runProgramSimulation);
pauseBtn.addEventListener('click', () => {
    isPaused = !isPaused;
    pauseBtn.textContent = isPaused ? '▶️ Reanudar' : '2. Pausar';
    updateStatus(isPaused ? '⏸️ Pausado' : '▶️ Reanudando...');
});
clearBtn.addEventListener('click', clearTrajectory);

window.addEventListener('resize', () => {
    if (camera && renderer) {
        camera.aspect = window.innerWidth / window.innerHeight;
        camera.updateProjectionMatrix();
        renderer.setSize(window.innerWidth, window.innerHeight);
    }
});

init3D();
initIOPanel();