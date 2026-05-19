// src/services/socketService.js
// Real-time sensor data streaming via Socket.IO
const logger = require('../utils/logger');
const { supabaseAdmin } = require('../utils/supabase');

function setupSocketIO(io) {
  // Namespace for sensor streaming
  const sensorNS = io.of('/sensor');

  sensorNS.on('connection', (socket) => {
    logger.info(`Socket connected: ${socket.id}`);

    // Join a patient room
    socket.on('join_patient', ({ patientId, token }) => {
      if (!patientId) return;
      socket.join(`patient:${patientId}`);
      logger.info(`Socket ${socket.id} joined patient:${patientId}`);
    });

    // Receive sensor data from mobile sensor page
    socket.on('sensor_reading', async (data) => {
      const { patientId, ax, ay, az, gx, gy, gz } = data;
      if (!patientId) return;

      const magnitude = Math.sqrt(ax * ax + ay * ay + az * az);

      try {
        const { data: inserted } = await supabaseAdmin
          .from('sensor_data')
          .insert({
            patient_id: patientId,
            accelerometer_x: ax, accelerometer_y: ay, accelerometer_z: az,
            gyroscope_x: gx, gyroscope_y: gy, gyroscope_z: gz,
            magnitude,
          })
          .select()
          .single();

        // Broadcast to dashboard clients watching this patient
        sensorNS.to(`patient:${patientId}`).emit('new_reading', {
          ...inserted,
          magnitude,
        });

        // Check simple fall threshold
        if (magnitude > 25) {
          const alertMsg = `Fall detected! Magnitude: ${magnitude.toFixed(1)} m/s²`;
          await supabaseAdmin.from('alerts').insert({
            patient_id: patientId,
            type: 'fall',
            severity: 'critical',
            message: alertMsg,
          });
          sensorNS.to(`patient:${patientId}`).emit('alert', {
            type: 'fall',
            severity: 'critical',
            message: alertMsg,
          });
        }
      } catch (err) {
        logger.error(`Socket sensor_reading error: ${err.message}`);
      }
    });

    socket.on('leave_patient', ({ patientId }) => {
      socket.leave(`patient:${patientId}`);
    });

    socket.on('disconnect', () => {
      logger.info(`Socket disconnected: ${socket.id}`);
    });
  });

  return sensorNS;
}

module.exports = setupSocketIO;
