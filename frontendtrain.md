# 3D TRAIN MODEL — IMPLEMENTATION GUIDE

## 1. Project Objective

Create a reusable, stylized 3D commuter/subway train for the transit tracking application.

The desired visual style is based on the two supplied reference images:

- Stylized low-poly 3D appearance.
- Isometric viewing angle.
- Long articulated train cars.
- Slightly rounded train bodies and roofs.
- Dark tinted windows running along the sides.
- Distinctive coloured roof and body accents.
- Dark flexible connectors between cars.
- Simple undercarriage and wheels.
- Soft shadows and muted environmental lighting.

The train should look like a miniature 3D transit simulation rather than a realistic photograph.

**Important architectural requirement:** There should only be ONE train model. Different train operators and routes should use the same geometry with different material colours.

For example:
- GO Transit: yellow/orange.
- NYC Subway: purple.
- Other operators: configurable colours.

## 2. Technology

Use:

- Three.js for 3D rendering.
- React Three Fiber if the application already uses React.
- JavaScript or TypeScript, following the existing project conventions.

The model must be procedural, meaning it is constructed using Three.js geometry rather than relying on an external image.

## 3. Installation

Install Three.js:

```bash
npm install three
```

If using React Three Fiber:

```bash
npm install @react-three/fiber @react-three/drei
```

## 4. Suggested Project Structure

Keep the 3D model separate from the application tracking logic.

Suggested structure:

```text
src/
├── components/
│   └── train/
│       ├── Train.jsx
│       ├── TrainScene.jsx
│       └── TrainControls.jsx
│
├── models/
│   └── trainModel.js
│
├── services/
│   └── trainTracking.js
│
└── App.jsx
```

Adapt this structure to the existing project instead of unnecessarily restructuring the application.

---

# 5. Complete Train Model Source Code

Create:

`src/models/trainModel.js`

Copy the following implementation into that file.

```javascript
import * as THREE from "three";

const DEFAULTS = {
  cars: 4,
  carLength: 8.2,
  carWidth: 2.65,
  carHeight: 2.35,
  gap: 0.34,

  colors: {
    primary: 0xffad16,
    secondary: 0xd58b22,
    window: 0x34383e,
    windowHighlight: 0x59616a,
    lowerBody: 0x55575a,
    undercarriage: 0x282b2f,
    connector: 0x202327,
    trim: 0xc3c1bd,
    headlight: 0xf5ead0,
  },
};

function createMaterial(color, roughness = 0.82) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness,
  });
}

function addBox(parent, size, position, material) {
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(...size),
    material
  );

  mesh.position.set(...position);
  mesh.castShadow = true;
  mesh.receiveShadow = true;

  parent.add(mesh);

  return mesh;
}

function createMaterials(colors) {
  return {
    primary: createMaterial(colors.primary),
    secondary: createMaterial(colors.secondary),
    window: createMaterial(colors.window, 0.38),
    windowHighlight: createMaterial(colors.windowHighlight),
    lower: createMaterial(colors.lowerBody),
    under: createMaterial(colors.undercarriage),
    connector: createMaterial(colors.connector),
    trim: createMaterial(colors.trim),
    light: new THREE.MeshStandardMaterial({
      color: colors.headlight,
      emissive: colors.headlight,
      emissiveIntensity: 0.45,
    }),
  };
}

function createCar(length, width, height, mats) {
  const car = new THREE.Group();

  const halfLength = length / 2;
  const halfWidth = width / 2;

  // Main lower body
  addBox(
    car,
    [length, height * 0.72, width],
    [0, height * 0.04, 0],
    mats.lower
  );

  // Upper body
  addBox(
    car,
    [length * 0.985, height * 0.43, width * 1.005],
    [0, height * 0.36, 0],
    mats.primary
  );

  // Both sides of the train
  for (const side of [-1, 1]) {

    // Coloured lower stripe
    addBox(
      car,
      [length * 0.94, height * 0.105, 0.035],
      [0, height * 0.02, side * (halfWidth + 0.019)],
      mats.secondary
    );

    // Dark continuous window band
    addBox(
      car,
      [length * 0.89, height * 0.235, 0.045],
      [0, height * 0.30, side * (halfWidth + 0.025)],
      mats.window
    );

    // Window dividers
    const windowCount = 8;
    const windowSpan = length * 0.82;

    for (let i = 0; i <= windowCount; i++) {
      const x =
        -windowSpan / 2 +
        (windowSpan / windowCount) * i;

      addBox(
        car,
        [0.075, height * 0.255, 0.065],
        [x, height * 0.30, side * (halfWidth + 0.052)],
        mats.trim
      );
    }

    // Window lower trim
    addBox(
      car,
      [length * 0.91, 0.055, 0.045],
      [0, height * 0.155, side * (halfWidth + 0.025)],
      mats.trim
    );
  }

  // Roof
  addBox(
    car,
    [length * 0.91, 0.075, width * 0.88],
    [0, height * 0.585, 0],
    mats.primary
  );

  // Undercarriage
  addBox(
    car,
    [length * 0.78, 0.34, width * 0.76],
    [0, -height * 0.39, 0],
    mats.under
  );

  // Wheels
  const wheelGeometry = new THREE.CylinderGeometry(
    0.34, 0.34, 0.18, 10
  );

  for (const x of [-length * 0.29, length * 0.29]) {
    for (const side of [-1, 1]) {

      const wheel = new THREE.Mesh(
        wheelGeometry,
        mats.under
      );

      wheel.position.set(
        x,
        -height * 0.43,
        side * (halfWidth * 0.66)
      );

      wheel.rotation.x = Math.PI / 2;
      wheel.castShadow = true;

      car.add(wheel);
    }
  }

  // Front and rear ends
  for (const end of [-1, 1]) {
    const x = end * (halfLength - 0.035);

    addBox(
      car,
      [0.11, height * 0.66, width * 0.94],
      [x, height * 0.04, 0],
      mats.lower
    );

    // Windshield
    addBox(
      car,
      [0.045, height * 0.32, width * 0.70],
      [end * (halfLength + 0.027), height * 0.34, 0],
      mats.window
    );

    // Headlights
    for (const side of [-1, 1]) {
      addBox(
        car,
        [0.055, 0.12, 0.12],
        [
          end * (halfLength + 0.06),
          -height * 0.19,
          side * width * 0.32
        ],
        mats.light
      );
    }
  }

  return car;
}

function createConnector(width, height, mats) {
  const connector = new THREE.Group();

  addBox(
    connector,
    [0.34, height * 0.78, width * 0.91],
    [0, 0, 0],
    mats.connector
  );

  // Accordion-style vertical ribs
  for (let i = 0; i < 5; i++) {
    const x = -0.14 + i * 0.07;

    addBox(
      connector,
      [0.035, height * 0.79, width * 0.925],
      [x, 0, 0],
      mats.under
    );
  }

  return connector;
}

export function createTrain(config = {}) {
  const cfg = {
    ...DEFAULTS,
    ...config,
    colors: {
      ...DEFAULTS.colors,
      ...(config.colors || {}),
    },
  };

  const count = Math.max(1, Math.floor(cfg.cars));

  const mats = createMaterials(cfg.colors);

  const train = new THREE.Group();

  train.name = "StylizedMetroTrain";

  const step = cfg.carLength + cfg.gap;

  const totalLength =
    count * cfg.carLength +
    (count - 1) * cfg.gap;

  const firstCenter =
    -totalLength / 2 + cfg.carLength / 2;

  for (let i = 0; i < count; i++) {

    const x = firstCenter + i * step;

    const car = createCar(
      cfg.carLength,
      cfg.carWidth,
      cfg.carHeight,
      mats
    );

    car.position.x = x;
    car.name = `TrainCar_${i + 1}`;

    train.add(car);

    // Add connector between cars
    if (i < count - 1) {
      const connector = createConnector(
        cfg.carWidth,
        cfg.carHeight,
        mats
      );

      connector.position.x =
        x + cfg.carLength / 2 + cfg.gap / 2;

      train.add(connector);
    }
  }

  train.userData.carCount = count;
  train.userData.length = totalLength;

  return train;
}
```

---

# 6. Train Colour Configuration

The train's geometry must remain identical regardless of operator.

Only its materials should change.

### GO Transit-inspired yellow

```javascript
const train = createTrain({
  cars: 4,
  colors: {
    primary: 0xffad16,
    secondary: 0xd58b22,
  },
});
```

### Purple subway

```javascript
const train = createTrain({
  cars: 4,
  colors: {
    primary: 0x8735a4,
    secondary: 0x9a456c,
  },
});
```

### Blue train

```javascript
const train = createTrain({
  cars: 4,
  colors: {
    primary: 0x2876b9,
    secondary: 0x174c80,
  },
});
```

Additional colours can be added without changing the model.

---

# 7. Integration with the 3D Scene

The model returns a `THREE.Group`.

Example:

```javascript
import * as THREE from "three";
import { createTrain } from "./models/trainModel";

const scene = new THREE.Scene();

const camera = new THREE.PerspectiveCamera(
  45,
  window.innerWidth / window.innerHeight,
  0.1,
  1000
);

camera.position.set(15, 12, 18);
camera.lookAt(0, 0, 0);

const renderer = new THREE.WebGLRenderer({
  antialias: true,
});

renderer.setSize(
  window.innerWidth,
  window.innerHeight
);

renderer.shadowMap.enabled = true;

const train = createTrain({
  cars: 4,
  colors: {
    primary: 0xffad16,
    secondary: 0xd58b22,
  },
});

scene.add(train);

// Lighting
const ambient = new THREE.AmbientLight(0xffffff, 2);
scene.add(ambient);

const directional = new THREE.DirectionalLight(
  0xffffff,
  2
);

directional.position.set(10, 20, 10);
directional.castShadow = true;

scene.add(directional);

// Animation
function animate() {
  requestAnimationFrame(animate);

  renderer.render(scene, camera);
}

animate();
```

Adapt scene setup to the application's existing rendering architecture rather than creating a duplicate renderer.

---

# 8. Live Train Tracking Integration

The eventual goal is to connect the model to live train information from the Go backend.

Expected architecture:

```text
Metrolinx / GO Transit Feed
           |
           v
       Go Backend
           |
           v
    Train Coordinates
           |
           v
      React Frontend
           |
           v
        Three.js
           |
           v
     Rendered Train
```

The 3D model and tracking logic should remain independent.

The tracking system should provide:

- Train identifier.
- Latitude.
- Longitude.
- Direction of travel.
- Route identifier.
- Operator colour configuration.

The rendering layer should receive normalized position and heading information.

### Movement requirements

1. Position the train according to its latest tracking coordinates.
2. Rotate the train according to its direction of travel.
3. Interpolate between location updates for smooth movement.
4. Avoid teleporting between GPS updates.
5. Support multiple trains simultaneously.
6. Keep train model creation separate from train position updates.

For geographic coordinates, use an appropriate map projection or local coordinate conversion before passing positions into Three.js.

Do not assume latitude and longitude can directly be used as ordinary 3D world coordinates.

---

# 9. Important Visual Refinements

The current procedural model is a starting point. It needs further refinement to achieve the appearance of the reference screenshots.

Prioritize the following:

### A. Rounded train body

The current model uses basic box geometry.

Improve it by introducing rounded edges and slightly curved body profiles.

Avoid sharp, perfectly rectangular edges.

### B. Rounded roof

The roof should have a subtle curved profile and wrap around the edges of the train.

The reference images have a distinctive smooth roof silhouette.

### C. Front and rear cab

Improve the train ends with:

- Angled front surfaces.
- Rounded corners.
- Larger dark windshields.
- Properly positioned headlights.
- Smooth transitions between the roof and front.

### D. Windows

The windows should form a continuous dark horizontal band.

Add subtle individual divisions and realistic spacing.

### E. Articulated connectors

The connections between cars should resemble flexible black accordion sections.

They should be visible from the isometric camera angle.

### F. Lighting and shading

Use:

- Soft shadows.
- Ambient lighting.
- Slightly muted materials.
- Smooth shading where appropriate.
- Simple geometry rather than photorealistic textures.

The desired result is stylized, clean and slightly cartoon-like.

---

# 10. Final Instructions to the Coding Agent

Use this README and the supplied reference images as the implementation specification.

The objective is to create a reusable 3D train component for the existing transit tracking application.

**Important requirements:**

1. Implement the supplied procedural model.
2. Preserve configurable colours.
3. Support different train lengths and car counts.
4. Improve the geometry to better match the supplied screenshots.
5. Keep the model reusable across different operators.
6. Integrate with the existing React application.
7. Keep rendering separate from backend tracking logic.
8. Ensure the train can be positioned, rotated and animated.
9. Avoid unnecessary dependencies.
10. Do not replace the 3D model with a 2D image or sprite.

The final appearance should closely resemble the stylized isometric subway trains in the reference images, with the ability to change the train's colours through code.

**Build the model first, verify its appearance in the browser, and then integrate live tracking.**