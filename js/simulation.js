// Developer Split-Screen Simulator, Web Audio Siren Alarms & GPS Trackers

(function () {
  let simInterval = null;
  let audioContext = null;
  let audioSirenInterval = null;

  window.simulation = {
    isSimulating: false,

    // Play synthetic sirens tone warning beeps via Web Audio API
    startSirenSound: function () {
      try {
        if (!audioContext) {
          audioContext = new (window.AudioContext || window.webkitAudioContext)();
        }
        
        const playTone = () => {
          if (audioContext.state === 'suspended') audioContext.resume();
          const osc = audioContext.createOscillator();
          const gain = audioContext.createGain();
          
          osc.connect(gain);
          gain.connect(audioContext.destination);
          
          // Siren sweeping frequency wave
          osc.frequency.setValueAtTime(600, audioContext.currentTime);
          osc.frequency.linearRampToValueAtTime(1200, audioContext.currentTime + 0.5);
          osc.frequency.linearRampToValueAtTime(600, audioContext.currentTime + 1.0);
          
          gain.gain.setValueAtTime(0.06, audioContext.currentTime);
          osc.start();
          osc.stop(audioContext.currentTime + 1.0);
        };

        playTone();
        if (audioSirenInterval) clearInterval(audioSirenInterval);
        audioSirenInterval = setInterval(playTone, 1100);
      } catch (e) {
        console.warn('Audio siren context blocked:', e);
      }
    },

    stopSirenSound: function () {
      if (audioSirenInterval) {
        clearInterval(audioSirenInterval);
        audioSirenInterval = null;
      }
    },

    // Play short positive chirp tone on dispatch acceptance
    playAcceptChirp: function () {
      try {
        const ctx = new (window.AudioContext || window.webkitAudioContext)();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        
        osc.connect(gain);
        gain.connect(ctx.destination);
        
        osc.frequency.setValueAtTime(880, ctx.currentTime);
        gain.gain.setValueAtTime(0.1, ctx.currentTime);
        
        osc.start();
        osc.stop(ctx.currentTime + 0.25);
      } catch(e) {}
    },

    // Simulated GPS driving engine
    toggleDriveSimulation: function (booking, driverProfile, targetLatLng, onStepCallback, onCompleteCallback) {
      if (this.isSimulating) {
        this.stopDriveSimulation();
        return;
      }

      this.isSimulating = true;
      const steps = 15;
      let currentStep = 0;

      const startLat = driverProfile.lat || 40.7484;
      const startLng = driverProfile.lng || -73.9857;

      const deltaLat = (targetLatLng.lat - startLat) / steps;
      const deltaLng = (targetLatLng.lng - startLng) / steps;

      simInterval = setInterval(async () => {
        currentStep++;
        
        const newLat = startLat + (deltaLat * currentStep);
        const newLng = startLng + (deltaLng * currentStep);

        // Update coordinates in DB / Sandbox
        try {
          const updated = await window.api.updateLocation(booking.id, driverProfile.id, newLat, newLng);
          
          // Callback to update local coordinate variables
          onStepCallback({ lat: newLat, lng: newLng });
        } catch(e) {
          console.error(e);
        }

        if (currentStep >= steps) {
          this.stopDriveSimulation();
          onCompleteCallback();
        }
      }, 1200);
    },

    stopDriveSimulation: function () {
      this.isSimulating = false;
      if (simInterval) {
        clearInterval(simInterval);
        simInterval = null;
      }
    }
  };
})();
