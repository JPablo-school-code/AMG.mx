import * as THREE from 'three';

const mount = document.querySelector('#probador-canvas');
const form = document.querySelector('#body-measurements');

function createLoftGeometry(profile, radialSegments = 48, curveSegments = 64) {
  const curve = new THREE.CatmullRomCurve3(
    profile.map(([x, y, z]) => new THREE.Vector3(x, y, z)),
    false,
    'centripetal',
  );
  const rings = curve.getPoints(curveSegments);
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let ringIndex = 0; ringIndex < rings.length; ringIndex += 1) {
    const [radiusX, y, radiusZ] = rings[ringIndex].toArray();
    const safeRadiusX = Math.max(radiusX, 0.001);
    const safeRadiusZ = Math.max(radiusZ, 0.001);

    for (let segment = 0; segment <= radialSegments; segment += 1) {
      const angle = (segment / radialSegments) * Math.PI * 2;
      positions.push(
        Math.cos(angle) * safeRadiusX,
        y,
        Math.sin(angle) * safeRadiusZ,
      );
      uvs.push(segment / radialSegments, ringIndex / curveSegments);
    }
  }

  const rowLength = radialSegments + 1;
  for (let ring = 0; ring < rings.length - 1; ring += 1) {
    for (let segment = 0; segment < radialSegments; segment += 1) {
      const current = ring * rowLength + segment;
      const next = current + rowLength;
      indices.push(current, next, current + 1, next, next + 1, current + 1);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function createLimbGeometry(profile, radialSegments = 32, curveSegments = 48) {
  const centerline = new THREE.CatmullRomCurve3(
    profile.map(([x, y, z]) => new THREE.Vector3(x, y, z)),
    false,
    'centripetal',
  );
  const radii = new THREE.CatmullRomCurve3(
    profile.map(([, y, , radiusX, radiusZ]) => new THREE.Vector3(radiusX, y, radiusZ)),
    false,
    'centripetal',
  );
  const positions = [];
  const uvs = [];
  const indices = [];
  const rowLength = radialSegments + 1;

  for (let ring = 0; ring <= curveSegments; ring += 1) {
    const progress = ring / curveSegments;
    const center = centerline.getPoint(progress);
    const [radiusX, , radiusZ] = radii.getPoint(progress).toArray();
    const safeRadiusX = Math.max(radiusX, 0.001);
    const safeRadiusZ = Math.max(radiusZ, 0.001);

    for (let segment = 0; segment <= radialSegments; segment += 1) {
      const angle = (segment / radialSegments) * Math.PI * 2;
      positions.push(
        center.x + Math.cos(angle) * safeRadiusX,
        center.y,
        center.z + Math.sin(angle) * safeRadiusZ,
      );
      uvs.push(segment / radialSegments, progress);
    }
  }

  for (let ring = 0; ring < curveSegments; ring += 1) {
    for (let segment = 0; segment < radialSegments; segment += 1) {
      const current = ring * rowLength + segment;
      const next = current + rowLength;
      indices.push(current, next, current + 1, next, next + 1, current + 1);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function initializeFittingRoom() {
  if (!mount || !form) return;

  const controls = {
    height: form.elements.namedItem('height'),
    chest: form.elements.namedItem('chest'),
    waist: form.elements.namedItem('waist'),
    hips: form.elements.namedItem('hips'),
  };
  const outputs = {
    height: document.querySelector('#height-value'),
    chest: document.querySelector('#chest-value'),
    waist: document.querySelector('#waist-value'),
    hips: document.querySelector('#hips-value'),
  };
  const sizeElement = document.querySelector('#recommended-size');
  const guidanceElement = document.querySelector('#size-guidance');

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#f7f3ef');
  scene.fog = new THREE.Fog('#f7f3ef', 4.5, 9);

  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 20);
  const renderer = (() => {
    try {
      return new THREE.WebGLRenderer({ antialias: true, alpha: false });
    } catch (error) {
      console.error('No fue posible iniciar el probador 3D:', error);
      mount.textContent = 'Este navegador no pudo iniciar la vista 3D. Puedes usar los controles de medidas.';
      mount.setAttribute('role', 'status');
      return null;
    }
  })();

  if (!renderer) return;

  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.VSMShadowMap;
  mount.prepend(renderer.domElement);

  scene.add(new THREE.HemisphereLight(0xfffaf4, 0x786b60, 1.8));

  const keyLight = new THREE.DirectionalLight(0xffead8, 3.2);
  keyLight.position.set(-2.6, 3.8, 3.2);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(1024, 1024);
  keyLight.shadow.camera.near = 0.1;
  keyLight.shadow.camera.far = 8;
  keyLight.shadow.camera.left = -1.6;
  keyLight.shadow.camera.right = 1.6;
  keyLight.shadow.camera.top = 2.4;
  keyLight.shadow.camera.bottom = -0.2;
  keyLight.shadow.normalBias = 0.035;
  keyLight.shadow.radius = 4;
  keyLight.shadow.blurSamples = 8;
  scene.add(keyLight);

  const fillLight = new THREE.DirectionalLight(0xffffff, 1.25);
  fillLight.position.set(2.5, 1.8, 2.4);
  scene.add(fillLight);

  const mannequin = new THREE.Group();
  scene.add(mannequin);

  const mannequinMaterial = new THREE.MeshStandardMaterial({
    color: '#c9b8a5',
    roughness: 0.78,
    metalness: 0,
  });
  const floorMaterial = new THREE.MeshStandardMaterial({
    color: '#e8e1da',
    roughness: 0.96,
    metalness: 0,
  });
  const floor = new THREE.Mesh(new THREE.CircleGeometry(1.45, 64), floorMaterial);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);

  let renderFrame = 0;

  function requestRender() {
    if (renderFrame) window.cancelAnimationFrame(renderFrame);
    renderFrame = window.requestAnimationFrame(() => {
      renderer.render(scene, camera);
      renderFrame = 0;
    });
  }

  function clearMannequin() {
    for (const mesh of mannequin.children) {
      mannequin.remove(mesh);
      mesh.geometry.dispose();
    }
  }

  function addEllipsoid(x, y, z, scaleX, scaleY, scaleZ) {
    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(1, 28, 20),
      mannequinMaterial,
    );
    mesh.position.set(x, y, z);
    mesh.scale.set(scaleX, scaleY, scaleZ);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mannequin.add(mesh);
    return mesh;
  }

  function getMeasurements() {
    return Object.fromEntries(
      Object.entries(controls).map(([name, input]) => [name, Number(input.value)]),
    );
  }

  function buildMannequin({ height, chest, waist, hips }) {
    clearMannequin();

    const stature = height / 100;
    const chestRadius = (chest / 100) / (Math.PI * 2);
    const waistRadius = (waist / 100) / (Math.PI * 2);
    const hipRadius = (hips / 100) / (Math.PI * 2);
    const shoulderRadius = chestRadius * 1.28;
    const chestDepth = chestRadius * 0.68;
    const waistDepth = waistRadius * 0.72;
    const hipDepth = hipRadius * 0.74;
    const neckRadius = stature * 0.039;

    const torsoProfile = [
      [hipRadius * 0.7, stature * 0.455, hipDepth * 0.72],
      [hipRadius * 0.92, stature * 0.48, hipDepth * 0.82],
      [hipRadius, stature * 0.535, hipDepth],
      [hipRadius * 0.96, stature * 0.585, hipDepth * 0.94],
      [waistRadius * 1.08, stature * 0.63, waistDepth * 1.04],
      [waistRadius, stature * 0.675, waistDepth],
      [chestRadius * 0.91, stature * 0.72, chestDepth * 0.96],
      [chestRadius, stature * 0.775, chestDepth],
      [chestRadius * 1.015, stature * 0.815, chestDepth * 0.94],
      [shoulderRadius, stature * 0.865, chestDepth * 0.76],
      [shoulderRadius * 0.78, stature * 0.885, chestDepth * 0.62],
      [neckRadius * 1.22, stature * 0.9, neckRadius * 1.1],
      [neckRadius, stature * 0.93, neckRadius * 0.9],
    ];
    const torso = new THREE.Mesh(createLoftGeometry(torsoProfile), mannequinMaterial);
    torso.castShadow = true;
    torso.receiveShadow = true;
    mannequin.add(torso);

    const head = addEllipsoid(
      0,
      stature * 0.95,
      0,
      stature * 0.055,
      stature * 0.071,
      stature * 0.06,
    );
    head.castShadow = false;

    for (const side of [-1, 1]) {
      const armX = shoulderRadius * 1.08;
      const armGeometry = createLimbGeometry([
        [side * armX, stature * 0.395, stature * 0.025, stature * 0.007, stature * 0.007],
        [side * armX, stature * 0.405, stature * 0.025, stature * 0.009, stature * 0.01],
        [side * armX, stature * 0.44, stature * 0.025, stature * 0.019, stature * 0.017],
        [side * armX, stature * 0.49, stature * 0.02, stature * 0.018, stature * 0.016],
        [side * armX * 1.04, stature * 0.56, stature * 0.016, stature * 0.026, stature * 0.023],
        [side * shoulderRadius * 1.13, stature * 0.665, stature * 0.01, stature * 0.033, stature * 0.03],
        [side * shoulderRadius * 1.07, stature * 0.76, 0, stature * 0.044, stature * 0.039],
        [side * shoulderRadius * 0.91, stature * 0.855, 0, stature * 0.046, stature * 0.042],
        [side * shoulderRadius * 0.72, stature * 0.88, 0, stature * 0.025, stature * 0.025],
      ]);
      const arm = new THREE.Mesh(armGeometry, mannequinMaterial);
      arm.castShadow = true;
      arm.receiveShadow = true;
      mannequin.add(arm);
    }

    const kneeY = stature * 0.275;
    const ankleY = stature * 0.065;
    const legX = hipRadius * 0.47;
    for (const side of [-1, 1]) {
      const legGeometry = createLimbGeometry([
        [side * legX * 1.08, ankleY, stature * 0.012, hipRadius * 0.2, hipRadius * 0.19],
        [side * legX * 1.08, stature * 0.105, stature * 0.008, hipRadius * 0.25, hipRadius * 0.24],
        [side * legX * 1.07, stature * 0.17, stature * 0.004, hipRadius * 0.34, hipRadius * 0.32],
        [side * legX * 1.04, kneeY, stature * 0.006, hipRadius * 0.38, hipRadius * 0.35],
        [side * legX, stature * 0.355, 0, hipRadius * 0.48, hipRadius * 0.43],
        [side * legX, stature * 0.435, 0, hipRadius * 0.57, hipRadius * 0.51],
        [side * legX * 0.92, stature * 0.49, 0, hipRadius * 0.48, hipRadius * 0.44],
      ]);
      const leg = new THREE.Mesh(legGeometry, mannequinMaterial);
      leg.castShadow = true;
      leg.receiveShadow = true;
      mannequin.add(leg);

      addEllipsoid(
        side * legX * 1.08,
        stature * 0.05,
        stature * 0.045,
        stature * 0.032,
        stature * 0.024,
        stature * 0.074,
      );
    }

    floor.position.y = 0;
    camera.position.set(0, stature * 0.52, stature * 2.08);
    camera.lookAt(0, stature * 0.52, 0);
  }

  function getRecommendedSize({ chest, waist, hips }) {
    if (chest <= 90 && waist <= 74 && hips <= 96) {
      return {
        size: 'Chica',
        guidance: 'Referencia aproximada para prendas de corte pequeño.',
      };
    }

    if (chest <= 102 && waist <= 86 && hips <= 108) {
      return {
        size: 'Mediana',
        guidance: 'Una referencia inicial para explorar el catálogo.',
      };
    }

    return {
      size: 'Grande',
      guidance: 'Revisa la guía de cada prenda para confirmar el ajuste.',
    };
  }

  function updateFittingRoom() {
    const measurements = getMeasurements();

    for (const [name, value] of Object.entries(measurements)) {
      outputs[name].value = `${value} cm`;
      outputs[name].textContent = `${value} cm`;
    }

    buildMannequin(measurements);
    const recommendation = getRecommendedSize(measurements);
    sizeElement.textContent = recommendation.size;
    guidanceElement.textContent = recommendation.guidance;
    requestRender();
  }

  function resizeRenderer() {
    const { width, height } = mount.getBoundingClientRect();
    if (width === 0 || height === 0) return;

    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
    requestRender();
  }

  for (const input of Object.values(controls)) {
    input.addEventListener('input', updateFittingRoom);
  }

  const resizeObserver = new ResizeObserver(resizeRenderer);
  resizeObserver.observe(mount);

  updateFittingRoom();
  resizeRenderer();
}

initializeFittingRoom();
