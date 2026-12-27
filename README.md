# SlQ_NetMonitor v1.0

**Desarrollador:** [SlQ](https://github.com/superlaloq)  
**Repositorio:** https://github.com/superlaloq/net-monitor

SlQ_NetMonitor es una aplicación local de primera fase para observar el tráfico de una red Linux, identificar direcciones IP visibles en el host y comparar la actividad actual con un histórico mensual simple.

> **Fase actual: análisis básico completada.** La aplicación no aprende ni activa todavía capas avanzadas de análisis estadístico, heurísticas nuevas o modelos externos. Cualquier ampliación posterior debe tratarse como una fase nueva y requerir autorización expresa.

## Qué incluye

- Página de bienvenida y menú lateral.
- Estado general del sistema y del sensor.
- Registro de eventos en la interfaz.
- Tráfico agregado de entrada y salida.
- Direcciones IP visibles en la tabla de vecinos y conexiones del sistema.
- Histórico mensual almacenado localmente.
- Observación de IP desconocidas.
- Alarma básica cuando una IP desconocida coincide con volumen elevado.
- Tema claro y oscuro.
- Sección de ayuda integrada.
- Icono propio y atribución del desarrollador.

## Datos capturados

| Dato | Origen | Uso |
|---|---|---|
| Interfaces de red | `os.networkInterfaces()` | Identifica nombre y dirección IPv4 del equipo. |
| IP vecinas | `ip neigh` | Detecta vecinos conocidos por el kernel. |
| Conexiones activas | `ss -Hntu` | Detecta conexiones TCP/UDP visibles. |
| MAC | Tabla `ip neigh` | Identifica la dirección física cuando está disponible. |
| Interfaz | Tabla de vecinos | Indica por qué enlace se observó la IP. |
| Estado | Tabla de vecinos | Marca alcanzable, obsoleto o desconocido. |
| Bytes recibidos | `/proc/net/dev` | Calcula descarga agregada por segundo. |
| Bytes enviados | `/proc/net/dev` | Calcula subida agregada por segundo. |
| Fecha y mes | Reloj del sistema | Agrupa datos en un resumen mensual. |

## Criterio de anomalía

El programa calcula:

```text
velocidad total = bytes recibidos por segundo + bytes enviados por segundo
porcentaje de umbral = velocidad total / 4 MiB por segundo
```

Una dirección aparece como **conocida** si es una IP local, `127.0.0.1`, `::1` o ya fue reconocida como interfaz del equipo. Las demás aparecen como **desconocidas**.

- Si hay IP desconocidas y la velocidad total supera 4 MiB/s, el estado pasa a `crítico`.
- Si hay IP desconocidas pero el volumen está dentro del límite, quedan en `observación`.
- Si no hay IP desconocidas, no se activa la alarma.

El histórico guarda el mayor número de IP únicas y el mayor tráfico observado durante el mes. Para el dato histórico mostrado como referencia se utiliza la media de hasta los tres meses anteriores. Cuando aún no existen meses anteriores, SlQ_NetMonitor usa 1 MiB/s como referencia inicial.

Estas reglas son heurísticas locales y conservadoras. La identificación de una IP no demuestra por sí sola que represente una amenaza.

## Limitaciones actuales

- Funciona mejor en Linux y requiere acceso a `/proc/net/dev`.
- `ip neigh` y `ss` pueden no existir o requerir permisos adicionales.
- Las medidas agregadas no atribuyen por separado los bytes a cada IP.
- “Carga por IP” reparte proporcionalmente el tráfico agregado entre las IP visibles; es una estimación hasta integrar medición por proceso/IP.
- El descubrimiento depende del estado ARP/vecinos y de las conexiones visibles.
- El umbral fijo no se adapta automáticamente al entorno.
- El histórico es local y no sincroniza equipos.
- No reemplaza a IDS, firewalls ni herramientas profesionales de análisis forense.

## Estructura

```text
net-monitor/
├── public/
│   ├── app.js       # Interacciones y vistas del navegador
│   ├── icon.svg     # Icono de SlQ_NetMonitor
│   ├── index.html   # Menú y estructura principal
│   └── styles.css   # Diseño responsivo y temas
├── src/
│   ├── routes/      # Reservado para futuros módulos de rutas
│   └── services/
│       └── monitor.js # Captura, histórico y criterio básico
├── data/
│   ├── history.json # Resumen mensual persistente
│   └── events.json  # Últimos eventos registrados
├── server.js        # Servidor Express y API REST
├── package.json
├── LICENSE
└── README.md
```

## Instalación y ejecución

Requisitos: Node.js 18 o posterior.

```bash
npm install
npm run dev
```

Abra `http://localhost:3000`.

Para ejecución sin Nodemon:

```bash
npm start
```

## API

| Método | Ruta | Resultado |
|---|---|---|
| `GET` | `/health` | Estado y datos completos del monitor. |
| `GET` | `/api/status` | Estado, tráfico, IP e interfaces. |
| `GET` | `/api/traffic` | Velocidad actual y umbral. |
| `GET` | `/api/ips` | Estado completo para mostrar IP conocidas y desconocidas. |
| `GET` | `/api/logs` | Eventos registrados. |
| `GET` | `/api/history` | Resúmenes mensuales. |
| `POST` | `/api/scan` | Ejecuta una captura manual y registra el evento. |

## Privacidad y seguridad

Los datos se mantienen en archivos locales dentro de `data/`. No se envían a servicios externos. Proteja el acceso al servidor si se abre fuera de `localhost`, porque la API puede revelar la topología de red.

## Licencia

Este proyecto está disponible bajo la licencia MIT. Consulte `LICENSE`.
