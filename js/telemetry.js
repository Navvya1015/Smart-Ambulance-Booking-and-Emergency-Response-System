// Real-Time Vital Telemetry & Glowing SVG ECG Sweeper Engine

(function () {
  window.telemetry = {
    activeIntervals: {},
    activeECGLoops: {},

    // Starts organic vital index fluctuations
    startVitalsMonitor: function (updateCallback) {
      if (this.activeIntervals.vitals) clearInterval(this.activeIntervals.vitals);

      // Starting seed vitals
      let heartRate = 82;
      let oxygenLevel = 98;
      let sysBP = 120;
      let diaBP = 80;

      const triggerUpdate = () => {
        // Organic random fluctuations
        heartRate += Math.floor(Math.random() * 5) - 2;
        heartRate = Math.max(60, Math.min(140, heartRate)); // Bound

        oxygenLevel += Math.floor(Math.random() * 3) - 1;
        oxygenLevel = Math.max(92, Math.min(100, oxygenLevel));

        sysBP += Math.floor(Math.random() * 7) - 3;
        sysBP = Math.max(105, Math.min(160, sysBP));

        diaBP += Math.floor(Math.random() * 5) - 2;
        diaBP = Math.max(65, Math.min(95, diaBP));

        updateCallback({
          heartRate,
          oxygenLevel,
          bloodPressure: `${sysBP}/${diaBP}`
        });
      };

      triggerUpdate();
      this.activeIntervals.vitals = setInterval(triggerUpdate, 3000);
    },

    stopVitalsMonitor: function () {
      if (this.activeIntervals.vitals) {
        clearInterval(this.activeIntervals.vitals);
        delete this.activeIntervals.vitals;
      }
    },

    // Animate glowing ECG waveform sweep inside SVG path
    startECG: function (svgElementId, targetBpm = 80) {
      const svg = document.getElementById(svgElementId);
      if (!svg) return;

      // Clean up previous animations if any
      if (this.activeECGLoops[svgElementId]) {
        cancelAnimationFrame(this.activeECGLoops[svgElementId]);
      }

      // Pre-calculate path nodes for high-fidelity cardiac spikes
      const width = svg.clientWidth || 300;
      const height = svg.clientHeight || 100;
      const midY = height / 2;

      // Draw baseline ECG shape: P-wave, PR-segment, QRS-complex, ST-segment, T-wave
      const ecgWaveformPattern = [
        0, 0, 0, 0, 0, 0, // Baseline
        0.05, 0.1, 0.05, 0, // P-wave (subtle bump)
        0, 0, // PR-segment
        -0.1, 0.9, -0.2, 0, // QRS-complex (high sharp spike)
        0, 0, // ST-segment
        0.1, 0.2, 0.1, 0, // T-wave (wider round bump)
        0, 0, 0, 0, 0, 0 // Baseline
      ];

      // Toggles speed scale based on heart rate
      let index = 0;
      let points = [];
      const maxPoints = 80;

      const drawPath = () => {
        // Cycle pattern frequency based on BPM
        const speedMultiplier = Math.max(1, targetBpm / 70);
        
        for (let i = 0; i < speedMultiplier; i++) {
          const val = ecgWaveformPattern[index % ecgWaveformPattern.length];
          const y = midY - (val * (height * 0.4));
          
          points.push(y);
          if (points.length > maxPoints) {
            points.shift();
          }
          
          index++;
        }

        // Translate points to SVG path polyline
        let pathD = `M 0 ${points[0] || midY}`;
        const stepWidth = width / maxPoints;

        for (let i = 1; i < points.length; i++) {
          pathD += ` L ${i * stepWidth} ${points[i]}`;
        }

        let pathElement = svg.querySelector('.ecg-sweep-line');
        if (!pathElement) {
          pathElement = document.createElementNS('http://www.w3.org/2000/svg', 'path');
          pathElement.setAttribute('class', 'ecg-sweep-line');
          pathElement.setAttribute('stroke', '#00d2ff');
          pathElement.setAttribute('stroke-width', '2.5');
          pathElement.setAttribute('fill', 'none');
          pathElement.setAttribute('style', 'filter: drop-shadow(0 0 5px #00d2ff)');
          svg.appendChild(pathElement);
        }

        pathElement.setAttribute('d', pathD);

        // Keep loop running
        this.activeECGLoops[svgElementId] = requestAnimationFrame(drawPath);
      };

      drawPath();
    },

    stopECG: function (svgElementId) {
      if (this.activeECGLoops[svgElementId]) {
        cancelAnimationFrame(this.activeECGLoops[svgElementId]);
        delete this.activeECGLoops[svgElementId];
      }
    }
  };
})();
