/**
 * ═══════════════════════════════════════════════════════════════════════════
 * SERVICIO: laserBluetoothService.ts
 * Driver Web Bluetooth para Distanciómetros Láser (Leica, Bosch, Mileseey).
 * Provee conexión inalámbrica directa en obra y modo simulador para testing.
 * ═══════════════════════════════════════════════════════════════════════════
 */

export interface LaserDeviceStatus {
  isConnected: boolean;
  deviceName: string | null;
  batteryPercent: number | null;
  lastMeasurementM: number | null;
  error: string | null;
}

export type MeasurementCallback = (distanceM: number) => void;
export type StatusCallback = (status: LaserDeviceStatus) => void;

class LaserBluetoothService {
  private device: BluetoothDevice | null = null;
  private server: BluetoothRemoteGATTServer | null = null;
  private measurementListeners = new Set<MeasurementCallback>();
  private statusListeners = new Set<StatusCallback>();
  private activeCharacteristicListeners: Array<{
    char: BluetoothRemoteGATTCharacteristic;
    listener: EventListener;
  }> = [];
  private readonly boundHandleDisconnect = () => {
    this.handleDisconnect();
  };

  private status: LaserDeviceStatus = {
    isConnected: false,
    deviceName: null,
    batteryPercent: null,
    lastMeasurementM: null,
    error: null
  };

  /**
   * Retorna una copia del estado actual del distanciómetro.
   */
  public getStatus(): LaserDeviceStatus {
    return { ...this.status };
  }

  /**
   * Suscribe oyentes de mediciones y cambios de estado (soporta múltiples suscriptores).
   */
  public subscribe(onMeasurement: MeasurementCallback, onStatusChange: StatusCallback): () => void {
    this.measurementListeners.add(onMeasurement);
    this.statusListeners.add(onStatusChange);
    onStatusChange({ ...this.status });

    return () => {
      this.measurementListeners.delete(onMeasurement);
      this.statusListeners.delete(onStatusChange);
    };
  }

  /**
   * Limpia cualquier error activo en el estado.
   */
  public clearError(): void {
    if (this.status.error) {
      this.status.error = null;
      this.notifyStatus();
    }
  }

  /**
   * Conecta al distanciómetro vía Web Bluetooth API nativa de Chrome / Android.
   */
  public async connect(): Promise<void> {
    const isIos = typeof navigator !== 'undefined' && /iPad|iPhone|iPod/.test(navigator.userAgent || '');
    if (!navigator.bluetooth) {
      this.status.error = isIos
        ? 'Safari en iOS no incluye Web Bluetooth de forma nativa. Para conectar tu distanciómetro láser en iPhone o iPad, abre RelevadorBIM desde un navegador con soporte BLE como Bluefy o WebBLE.'
        : 'Web Bluetooth no está soportado en este navegador. Usa Chrome o Edge.';
      this.notifyStatus();
      return;
    }

    try {
      this.status.error = null;
      this.notifyStatus();

      // Solicitar dispositivo con filtros para marcas comunes o cualquier medidor BLE
      const device = await navigator.bluetooth.requestDevice({
        acceptAllDevices: true,
        optionalServices: [
          'battery_service',
          '0000ffe0-0000-1000-8000-00805f9b34fb', // Mileseey / Duka / Atuman
          '3ab10100-f831-4395-b29d-570977d5bf94', // Leica DISTO
          '0000181a-0000-1000-8000-00805f9b34fb'  // Environmental Sensing / Distance GATT
        ]
      });

      this.cleanupGattListeners();
      this.device = device;
      this.status.deviceName = device.name || 'Distanciómetro Láser';

      device.addEventListener('gattserverdisconnected', this.boundHandleDisconnect);

      const server = await device.gatt?.connect();
      if (!server) throw new Error('No se pudo conectar al servidor GATT');
      this.server = server;

      this.status.isConnected = true;
      this.notifyStatus();

      // Intentar suscribir a características de distancia
      await this.setupGattListeners(server);
    } catch (err: unknown) {
      const errorObj = err instanceof Error ? err : null;
      if (errorObj?.name !== 'NotFoundError') {
        this.status.error = errorObj?.message || 'Error al conectar dispositivo Bluetooth';
      }
      this.status.isConnected = false;
      this.notifyStatus();
    }
  }

  /**
   * Desconecta el dispositivo actual.
   */
  public disconnect(): void {
    if (this.server?.connected) {
      this.server.disconnect();
    } else if (this.device?.gatt?.connected) {
      this.device.gatt.disconnect();
    }
    this.handleDisconnect();
  }

  /**
   * Emula una medición (para testing en desktop o cuando se ingresa con teclado táctil).
   */
  public simulateMeasurement(distanceM: number): void {
    this.status.lastMeasurementM = distanceM;
    this.notifyStatus();
    for (const listener of this.measurementListeners) {
      listener(distanceM);
    }
  }

  private cleanupGattListeners(): void {
    for (const { char, listener } of this.activeCharacteristicListeners) {
      try {
        char.removeEventListener('characteristicvaluechanged', listener);
      } catch {
        // Ignorar en desconexión forzada
      }
    }
    this.activeCharacteristicListeners = [];
    if (this.device) {
      try {
        this.device.removeEventListener('gattserverdisconnected', this.boundHandleDisconnect);
      } catch {
        // Ignorar
      }
    }
  }

  private handleDisconnect(): void {
    this.cleanupGattListeners();
    this.status.isConnected = false;
    this.status.deviceName = null;
    this.server = null;
    this.device = null;
    this.notifyStatus();
  }

  private notifyStatus(): void {
    const snapshot = { ...this.status };
    for (const listener of this.statusListeners) {
      listener(snapshot);
    }
  }

  private async setupGattListeners(server: BluetoothRemoteGATTServer): Promise<void> {
    try {
      const services = await server.getPrimaryServices();
      for (const svc of services) {
        // Ignorar servicio de batería para no interpretar nivel de batería como distancia métrica
        if (svc.uuid.toLowerCase().includes('180f')) continue;
        let chars: BluetoothRemoteGATTCharacteristic[] = [];
        try {
          chars = await svc.getCharacteristics();
        } catch {
          continue;
        }
        for (const char of chars) {
          if (char.properties.notify || char.properties.indicate) {
            try {
              await char.startNotifications();
              const listener: EventListener = (e: Event) => {
                const target = e.target as BluetoothRemoteGATTCharacteristic | null;
                if (target?.value) {
                  this.parseLaserData(target.value);
                }
              };
              char.addEventListener('characteristicvaluechanged', listener);
              this.activeCharacteristicListeners.push({ char, listener });
            } catch {
              // Continuar suscribiendo el resto de características si una falla
            }
          }
        }
      }
    } catch {
      // Si el escaneo genérico falla, la conexión sigue activa para lectura bajo demanda
    }
  }

  private parseLaserData(dataView: DataView): void {
    try {
      // 1. Detectar si el frame es texto ASCII imprimible (ej: "DIST 3.450 m") antes de Float32
      let isPrintableAscii = dataView.byteLength > 0;
      for (let i = 0; i < dataView.byteLength; i++) {
        const b = dataView.getUint8(i);
        if (b !== 10 && b !== 13 && b !== 9 && (b < 32 || b > 126)) {
          isPrintableAscii = false;
          break;
        }
      }

      if (isPrintableAscii) {
        const textDecoder = new TextDecoder();
        const str = textDecoder.decode(dataView);
        const match = str.match(/([0-9]+\.[0-9]+)/);
        if (match) {
          const valM = parseFloat(match[1]);
          if (!isNaN(valM) && valM > 0.05 && valM < 200.0) {
            this.simulateMeasurement(Number(valM.toFixed(3)));
          }
        }
        return;
      }

      // 2. Formato binario IEEE-754 flotante de 32 bits Little Endian
      if (dataView.byteLength >= 4) {
        const floatVal = dataView.getFloat32(0, true);
        if (floatVal > 0.05 && floatVal < 100.0) {
          const valM = Number(floatVal.toFixed(3));
          this.simulateMeasurement(valM);
        }
      }
    } catch {
      // Ignorar cuadros de control
    }
  }
}

export const laserBluetoothService = new LaserBluetoothService();
