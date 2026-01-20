# 🧪 Plan de Testing - Sistema de Frames

## Estado: Fase 9 - Testing y Validación Completa

### ✅ Verificaciones Completadas

1. **Análisis estático de código**: Sin errores de compilación
2. **Revisión de implementación**:
   - ✅ config.js: savedFrames, DEFAULT_FRAME, constantes
   - ✅ blocks.js: define_frame, use_frame bloques visuales
   - ✅ generators.js: Código educativo e industrial (UR3e, ABB, Fanuc)
   - ✅ simulator.js: Transformaciones 3D y visualización de frames

### 📋 Casos de Prueba a Realizar

#### Test 1: Definición Básica de Frame
**Objetivo**: Verificar que se puede definir un frame y visualizarlo

**Pasos**:
1. Abrir index.html en navegador (http://localhost:8080)
2. Arrastrar bloque "Definir Frame" desde categoría "Poses/Puntos"
3. Configurar: Nombre="mesa1", X=200, Y=300, Z=0, Rz=45
4. Generar código educativo
5. Generar código industrial (UR3e, ABB, Fanuc)

**Resultado esperado**:
- Educativo: "Definir Frame: mesa1 (Origen: X:200, Y:300, Z:0, Rotación: Rx:0, Ry:0, Rz:45)"
- UR3e: `mesa1_frame = p[0.2000, 0.3000, 0.0000, 0.0000, 0.0000, 0.7854]`
- ABB: `PERS wobjdata wobj_mesa1:=[FALSE,TRUE,"",[...quaternion...],[[0,0,0],[1,0,0,0]]];`
- Fanuc: Comentarios explicando UFRAME[1]

#### Test 2: Uso de Frame en Movimientos
**Objetivo**: Verificar que los movimientos se transforman correctamente

**Pasos**:
1. Definir frame "pieza1" en X=200, Y=300, Z=0
2. Añadir bloque "Usar Frame" → seleccionar "pieza1"
3. Definir punto "home" en X=0, Y=0, Z=50
4. Añadir "Mover Articular" → usar punto "home"
5. Generar código y simular

**Resultado esperado**:
- Educativo: "Activar Frame: pieza1" → "Todos los movimientos siguientes serán relativos a este frame"
- UR3e: `movej(pose_trans(pieza1_frame, p[0.0000, 0.0000, 0.0500, ...]))`
- ABB: `MoveJ home, v200, z50, tool0\WObj:=wobj_pieza1;`
- Simulador: TCP se mueve a (200, 300, 50) en coordenadas absolutas

#### Test 3: Cambio de Frame Activo
**Objetivo**: Verificar que se puede cambiar entre frames

**Pasos**:
1. Definir frame "mesa1" en X=0, Y=0, Z=0
2. Definir frame "mesa2" en X=500, Y=0, Z=0
3. Usar frame "mesa1" → mover a (100, 0, 50)
4. Usar frame "mesa2" → mover a (100, 0, 50)
5. Usar frame "WORLD" → mover a (250, 0, 50)
6. Simular

**Resultado esperado**:
- Primer movimiento: TCP en (100, 0, 50) absoluto
- Segundo movimiento: TCP en (600, 0, 50) absoluto (500 + 100)
- Tercer movimiento: TCP en (250, 0, 50) absoluto

#### Test 4: Frame con Rotación
**Objetivo**: Verificar transformaciones con frame rotado

**Pasos**:
1. Definir frame "rotado" en X=100, Y=100, Z=0, Rz=90°
2. Usar frame "rotado"
3. Mover a punto local (50, 0, 0)
4. Simular

**Resultado esperado**:
- Punto local (50, 0, 0) → Punto global (100, 150, 0) debido a rotación de 90°

#### Test 5: Integración con Simulador 3D
**Objetivo**: Verificar visualización de frames

**Pasos**:
1. Abrir simulator.html
2. Crear programa con 2 frames definidos
3. Ejecutar simulación
4. Observar:
   - Ejes de coordenadas visuales para cada frame
   - Etiquetas con nombres de frames
   - Transformaciones correctas de movimientos

**Resultado esperado**:
- Frames visibles como ejes XYZ de 150mm
- Etiquetas legibles sobre cada frame
- Trayectorias TCP correctas respecto a frames activos
- Indicador "[Frame: nombre]" en display de bloque actual

#### Test 6: Zona de Movimiento Configurable
**Objetivo**: Verificar parámetro de zona en ABB

**Pasos**:
1. Añadir "Mover Lineal" a un punto
2. Cambiar zona de z50 a z1 (preciso) y z100 (rápido)
3. Generar código ABB

**Resultado esperado**:
- ABB: `MoveL punto, v200, z1, tool0\WObj:=wobj0;` (según selección)
- UR3e: Ignora zona (no aplica)
- Fanuc: Siempre FINE

#### Test 7: Paletizado con Frames
**Objetivo**: Verificar que paletizado respeta frame activo

**Pasos**:
1. Definir frame "pallet1" en X=300, Y=400, Z=0
2. Usar frame "pallet1"
3. Añadir bloque "Paletizado Completo"
4. Configurar origen pallet en (0, 0, 0) LOCAL
5. Simular

**Resultado esperado**:
- Grid de paletizado se genera en coordenadas globales (300, 400, 0) + offsets

### 🐛 Problemas Conocidos a Verificar

1. **Orden de transformación**: Verificar que rotación + traslación se aplican en orden correcto
2. **Cuaterniones ABB**: Validar conversión Euler → Quaternion
3. **Frames anidados**: Sistema actual no soporta frames relativos a otros frames (documentado como limitación)
4. **Dropdown dinámico**: Verificar que dropdown de use_frame se actualiza al definir nuevos frames

### 📊 Checklist Final

- [ ] Test 1: Definición básica
- [ ] Test 2: Uso en movimientos
- [ ] Test 3: Cambio de frame activo
- [ ] Test 4: Frame con rotación
- [ ] Test 5: Simulador 3D
- [ ] Test 6: Zona configurable
- [ ] Test 7: Paletizado con frames
- [ ] Código educativo legible
- [ ] Código UR3e ejecutable
- [ ] Código ABB ejecutable
- [ ] Código Fanuc ejecutable
- [ ] Sin errores en consola del navegador
- [ ] Documentación actualizada

### 🎯 Criterios de Aceptación

**Mínimo viable**:
- Frames se definen y almacenan correctamente
- use_frame cambia contexto de coordenadas
- Código industrial es sintácticamente correcto
- Simulador muestra transformaciones básicas

**Calidad completa**:
- Transformaciones con rotación funcionan correctamente
- Visualización 3D de frames es clara
- Código generado es ejecutable en robots reales
- Todos los casos de prueba pasan sin errores

---

## 🚀 Próximos Pasos

1. Ejecutar navegador y realizar Tests 1-7
2. Documentar cualquier bug encontrado
3. Ajustar implementación según resultados
4. Actualizar documentación con limitaciones/características
5. Marcar Fase 9 como completada
