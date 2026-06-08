// Master UI Page Router, Authenticators & Dashboards Render Manager

(function () {
  let currentUser = null;
  let activeBooking = null;
  let hospitalsCached = [];
  let currentActivePage = 'home';
  
  // Developer Split-Screen State
  let isSplitSimMode = false;
  
  // Shared Caches for in-app messaging log
  let chatMessagesLog = [];

  // Global Features state
  let isVoiceAssistEnabled = false;

  // ==========================================
  // TEXT TO SPEECH UTILITY
  // ==========================================
  window.speak = function(text) {
    if (!isVoiceAssistEnabled) return;
    if ('speechSynthesis' in window) {
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.rate = 1.1; // slightly faster for emergencies
      window.speechSynthesis.speak(utterance);
    }
  };

  // ==========================================
  // TOAST NOTIFICATION UTILITY
  // ==========================================
  window.showToast = function(title, message, type = 'info', iconClass = 'fa-solid fa-circle-info') {
    let container = document.getElementById('toast-container');
    if (!container) {
      container = document.createElement('div');
      container.id = 'toast-container';
      document.body.appendChild(container);
    }

    const toast = document.createElement('div');
    toast.className = `toast ${type}`;

    // Map types to icons if iconClass is default
    if (iconClass === 'fa-solid fa-circle-info') {
      if (type === 'error') iconClass = 'fa-solid fa-circle-exclamation';
      if (type === 'success') iconClass = 'fa-solid fa-circle-check';
      if (type === 'warning') iconClass = 'fa-solid fa-triangle-exclamation';
    }

    toast.innerHTML = `
      <div class="toast-icon"><i class="${iconClass}"></i></div>
      <div class="toast-content">
        <div class="toast-title">${title}</div>
        <div class="toast-message">${message}</div>
      </div>
    `;

    container.appendChild(toast);

    // Trigger reflow for transition
    toast.offsetHeight;
    toast.classList.add('show');

    setTimeout(() => {
      toast.classList.remove('show');
      setTimeout(() => toast.remove(), 400);
    }, 4000);
  };


  // Initialize page load
  window.addEventListener('DOMContentLoaded', async () => {
    // 1. Setup Lucide SVG icon generators
    

    // 2. Cache hospitals list for fast coordinates lookups
    try {
      hospitalsCached = await window.api.fetchHospitals();
    } catch (e) {
      console.error(e);
    }

    // 3. Restore session
    currentUser = window.api.getCurrentUser();
    updateHeaderNavigation();

    if (currentUser) {
      currentActivePage = currentUser.role === 'admin' ? 'admin' : currentUser.role;
      switchPage(currentActivePage);
    } else {
      switchPage('home');
    }

    // 4. Bind settings credential values
    const connKeys = window.api.getConnectionKeys();
    document.getElementById('settings-url-input').value = connKeys.url;
    document.getElementById('settings-key-input').value = connKeys.key;
    if (!window.isSandboxMode) {
      document.getElementById('connection-status-text').innerText = 'Supabase Connected';
      document.getElementById('connection-status-text').parentElement.style.color = '#34c759';
      document.getElementById('connection-status-text').parentElement.style.borderColor = 'rgba(52, 199, 89, 0.2)';
    }

    // 5. Establish Supabase Postgres Realtime / Sandbox subscriptions
    setupRealtimeSubscriptions();

    // 6. Bind all DOM click listeners
    bindDOMEvents();

    // 7. Show Guidelines Modal on first load
    if (!localStorage.getItem('rapidaid_guidelines_seen')) {
      const modal = document.getElementById('guidelines-modal');
      const overlay = document.getElementById('guidelines-overlay');
      if (modal && overlay) {
        overlay.style.display = 'block';
        modal.style.display = 'block';
      }
    }
  });

  // Sync session across reloads for active bookings
  async function syncActiveBooking() {
    if (!currentUser) return;
    try {
      const bookings = await window.api.fetchBookings();
      // Find the most recent active non-completed booking
      const active = bookings.find(b => b.status !== 'completed' && b.status !== 'cancelled' && b.status !== 'pending' && 
        (b.patient_id === currentUser.id || b.driver_id === currentUser.id || b.hospital_id === currentUser.hospital_id || currentUser.role === 'admin')
      );
      if (active) {
        activeBooking = active;
      } else {
        activeBooking = null;
        if (currentUser.role === 'driver' || currentUser.role === 'admin') {
          const pending = bookings.find(b => b.status === 'pending');
          if (pending) setTimeout(() => renderDriverDispatchOverlay(pending), 500);
        }
      }
    } catch (e) {
      console.error(e);
    }
  }

  // Bind all click events
  function bindDOMEvents() {
    // Nav links
    document.getElementById('nav-logo-btn').addEventListener('click', (e) => { e.preventDefault(); switchPage('home'); });
    document.getElementById('nav-overview-btn').addEventListener('click', (e) => { e.preventDefault(); switchPage('home'); });
    document.getElementById('nav-hotlines-btn').addEventListener('click', (e) => { e.preventDefault(); switchPage('support'); });
    document.getElementById('nav-login-btn').addEventListener('click', (e) => { e.preventDefault(); showAuthPage('patient'); });
    
    // Guidelines Modal Close
    const closeGuideBtn = document.getElementById('close-guidelines-btn');
    if (closeGuideBtn) {
      closeGuideBtn.addEventListener('click', () => {
        localStorage.setItem('rapidaid_guidelines_seen', 'true');
        document.getElementById('guidelines-modal').style.display = 'none';
        document.getElementById('guidelines-overlay').style.display = 'none';
      });
    }
    
    // Shared Feature: Theme Toggle
    document.getElementById('theme-toggle-btn').addEventListener('click', () => {
      const root = document.documentElement;
      if (root.getAttribute('data-theme') === 'light') {
        root.removeAttribute('data-theme');
        window.showToast('Theme Updated', 'Dark mode enabled.', 'success');
      } else {
        root.setAttribute('data-theme', 'light');
        window.showToast('Theme Updated', 'Light mode enabled.', 'success');
      }
    });

    // Shared Feature: Voice Assist Toggle
    document.getElementById('voice-assist-btn').addEventListener('click', (e) => {
      isVoiceAssistEnabled = !isVoiceAssistEnabled;
      const icon = e.currentTarget.querySelector('i');
      if (isVoiceAssistEnabled) {
        icon.classList.remove('fa-volume-xmark');
        icon.classList.add('fa-volume-high');
        e.currentTarget.style.color = 'var(--color-success)';
        window.showToast('Voice Assist', 'Emergency Text-to-Speech Enabled.', 'success');
        window.speak("Voice assistance activated.");
      } else {
        icon.classList.remove('fa-volume-high');
        icon.classList.add('fa-volume-xmark');
        e.currentTarget.style.color = 'var(--text-secondary)';
        window.showToast('Voice Assist', 'Emergency Text-to-Speech Disabled.', 'info');
      }
    });

    // Shared Feature: Guided Tour
    document.getElementById('tour-btn').addEventListener('click', () => {
      if (typeof introJs !== 'undefined') {
        introJs().setOptions({
          steps: [
            { intro: "Welcome to RapidAid! Let's take a quick tour." },
            { element: document.querySelector('.role-grid'), intro: "Select the module you want to enter here." },
            { element: document.querySelector('#tour-btn'), intro: "You can restart this tour anytime!" }
          ]
        }).start();
      } else {
        window.showToast('Error', 'Tour library not loaded yet.', 'error');
      }
    });
    
    document.getElementById('nav-dashboard-btn').addEventListener('click', (e) => { 
      e.preventDefault(); 
      if (currentUser) switchPage(currentUser.role === 'admin' ? 'admin' : currentUser.role);
    });

    document.getElementById('logout-btn').addEventListener('click', (e) => {
      e.preventDefault();
      window.api.logout();
      currentUser = null;
      activeBooking = null;
      isSplitSimMode = false;
      document.getElementById('simulation-grid-viewport').style.display = 'none';
      document.getElementById('single-page-viewport').style.display = 'block';
      updateHeaderNavigation();
      switchPage('home');
    });

    // Connection settings modal togglers
    document.getElementById('open-settings-btn').addEventListener('click', () => {
      document.getElementById('settings-overlay-bg').style.display = 'block';
      document.getElementById('settings-modal-panel').style.display = 'block';
    });
    const hideSettings = () => {
      document.getElementById('settings-overlay-bg').style.display = 'none';
      document.getElementById('settings-modal-panel').style.display = 'none';
    };
    document.getElementById('close-settings-btn-icon').addEventListener('click', hideSettings);
    document.getElementById('settings-overlay-bg').addEventListener('click', hideSettings);

    // Connection Settings form submit
    document.getElementById('settings-connection-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const url = document.getElementById('settings-url-input').value.trim();
      const key = document.getElementById('settings-key-input').value.trim();
      window.api.saveConnection(url, key);
    });
    document.getElementById('clear-settings-btn').addEventListener('click', () => {
      window.api.saveConnection(null, null);
    });

    // Landing Page Role card triggers
    document.querySelectorAll('.role-card').forEach(card => {
      card.addEventListener('click', () => {
        const role = card.getAttribute('data-role');
        showAuthPage(role);
      });
    });



    document.getElementById('auth-role-select').addEventListener('change', (e) => {
      handleAuthRoleChange(e.target.value);
    });

    // Submit Auth Form
    document.getElementById('auth-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      
      const role = document.getElementById('auth-role-select').value;
      const email = document.getElementById('auth-email-input').value.trim();
      const password = document.getElementById('auth-password-input').value.trim();
      const name = document.getElementById('auth-name-input').value.trim();
      const phone = document.getElementById('auth-phone-input').value.trim();
      const vehicle = document.getElementById('auth-vehicle-input').value.trim();
      const hospital = document.getElementById('auth-hospital-select').value;

      const isRegister = document.getElementById('auth-name-group').style.display !== 'none';

      // Advanced Frontend Validation
      if (!email || !password) {
        window.showToast("Validation Error", "Email and Password are required.", "warning");
        return;
      }

      if (isRegister) {
        if (!name) {
          window.showToast("Validation Error", "Full Name is required for registration.", "warning");
          return;
        }
        if (role === 'driver' && !vehicle) {
          window.showToast("Validation Error", "Ambulance License Plate is required for drivers.", "warning");
          return;
        }
      }

      const submitBtn = document.getElementById('auth-submit-btn');
      const originalText = submitBtn.innerHTML;
      submitBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Authenticating...';
      submitBtn.disabled = true;

      try {
        if (isRegister) {
          currentUser = await window.api.register({
            email, password, name, role, phone, vehicleNumber: vehicle, hospitalId: hospital
          });
          window.showToast("Success", "Account created successfully!", "success");
        } else {
          currentUser = await window.api.login(email, password, role);
          window.showToast("Success", "Logged in successfully!", "success");
        }

        updateHeaderNavigation();
        currentActivePage = currentUser.role === 'admin' ? 'admin' : currentUser.role;
        switchPage(currentActivePage);
      } catch (err) {
        window.showToast("Authentication Failed", err.message, "error");
      } finally {
        submitBtn.innerHTML = originalText;
        submitBtn.disabled = false;
      }
    });

    // Toggle login/register UI
    document.getElementById('auth-toggle-mode-btn').addEventListener('click', () => {
      const isRegister = document.getElementById('auth-name-group').style.display !== 'none';
      const submitBtn = document.getElementById('auth-submit-btn');
      const title = document.getElementById('auth-title');
      const toggleLabel = document.getElementById('auth-toggle-label');
      const toggleBtn = document.getElementById('auth-toggle-mode-btn');

      if (isRegister) {
        submitBtn.innerHTML = `<i class="fa-solid fa-right-to-bracket"  style="width: 16px; height: 16px;"></i> Login to Dashboard`;
        title.innerText = 'Incident Login Cabin';
        toggleLabel.innerText = 'First time deploying? ';
        toggleBtn.innerText = 'Create Account';
        document.getElementById('auth-name-group').style.display = 'none';
        document.getElementById('auth-phone-group').style.display = 'none';
        document.getElementById('auth-vehicle-group').style.display = 'none';
        document.getElementById('auth-hospital-group').style.display = 'none';
      } else {
        submitBtn.innerHTML = `<i class="fa-solid fa-user-plus"  style="width: 16px; height: 16px;"></i> Create operational profile`;
        title.innerText = 'Create Dispatch Profile';
        toggleLabel.innerText = 'Already registered? ';
        toggleBtn.innerText = 'Access Cabin Login';
        document.getElementById('auth-name-group').style.display = 'flex';
        document.getElementById('auth-phone-group').style.display = 'flex';
        handleAuthRoleChange(document.getElementById('auth-role-select').value);
      }
      
    });

    // Developer Split-Screen Simulator Toggle click
    document.getElementById('toggle-sim-btn').addEventListener('click', () => {
      isSplitSimMode = !isSplitSimMode;
      const btnText = document.getElementById('sim-btn-text');
      const toggleBtn = document.getElementById('toggle-sim-btn');

      if (isSplitSimMode) {
        btnText.innerText = 'Simulation On';
        toggleBtn.style.color = 'var(--color-success)';
        toggleBtn.style.borderColor = 'rgba(52, 199, 89, 0.2)';
        toggleBtn.style.background = 'rgba(52, 199, 89, 0.05)';
        
        document.getElementById('single-page-viewport').style.display = 'none';
        document.getElementById('simulation-grid-viewport').style.display = 'block';
        
        renderSplitSimulatorGrid();
      } else {
        btnText.innerText = 'Simulation Off';
        toggleBtn.style.color = 'var(--color-medical)';
        toggleBtn.style.borderColor = 'rgba(0, 210, 255, 0.2)';
        toggleBtn.style.background = 'none';
        
        document.getElementById('simulation-grid-viewport').style.display = 'none';
        document.getElementById('single-page-viewport').style.display = 'block';
        
        switchPage(currentActivePage);
      }
    });

    // Realtime alerts dispatcher on sandbox sirens
    window.addEventListener('driver-siren-alert', (e) => {
      if (currentUser && currentUser.role === 'driver' && !activeBooking) {
        renderDriverDispatchOverlay(e.detail);
      }
    });
  }

  // Setup database hooks for real-time reactions
  function setupRealtimeSubscriptions() {
    // 1. Subscribe to Bookings and Hospitals table changes
    window.api.subscribeToChanges(async (payload) => {
      const { type, data } = payload;
      
      if (type === 'booking') {
        if (activeBooking && activeBooking.id === data.id) {
          activeBooking = data;
          triggerDashboardsReRender();
        } else if (!activeBooking && data.status === 'pending') {
          // If no active booking and driver is online, notify them!
          if (currentUser && currentUser.role === 'driver') {
            renderDriverDispatchOverlay(data);
          }
        }
      } else if (type === 'hospital') {
        hospitalsCached = hospitalsCached.map(h => h.id === data.id ? data : h);
        triggerDashboardsReRender();
      }
    });

    // 2. Subscribe to driver coordinate broadcasts
    window.api.subscribeToBroadcasts('telemetry', 'location-update', (payload) => {
      const { bookingId, lat, lng } = payload;
      if (activeBooking && activeBooking.id === bookingId) {
        // Feed coordinate update into mapping overlay
        activeBooking.driver_lat = lat;
        activeBooking.driver_lng = lng;

        if (isSplitSimMode) {
          window.maps.updateTracker('sim-patient-tracker-map', { lat: activeBooking.pickup_lat, lng: activeBooking.pickup_lng }, activeBooking, { lat, lng }, activeBooking.status, hospitalsCached);
          window.maps.updateTracker('sim-driver-tracker-map', { lat: activeBooking.pickup_lat, lng: activeBooking.pickup_lng }, activeBooking, { lat, lng }, activeBooking.status, hospitalsCached);
          window.maps.updateTracker('sim-hospital-tracker-map', { lat: activeBooking.pickup_lat, lng: activeBooking.pickup_lng }, activeBooking, { lat, lng }, activeBooking.status, hospitalsCached);
        } else {
          if (currentActivePage === 'patient') {
            window.maps.updateTracker('patient-tracker-map', { lat: activeBooking.pickup_lat, lng: activeBooking.pickup_lng }, activeBooking, { lat, lng }, activeBooking.status, hospitalsCached);
          } else if (currentActivePage === 'driver') {
            window.maps.updateTracker('driver-tracker-map', { lat: activeBooking.pickup_lat, lng: activeBooking.pickup_lng }, activeBooking, { lat, lng }, activeBooking.status, hospitalsCached);
          } else if (currentActivePage === 'hospital') {
            window.maps.updateTracker('hospital-tracker-map', { lat: activeBooking.pickup_lat, lng: activeBooking.pickup_lng }, activeBooking, { lat, lng }, activeBooking.status, hospitalsCached);
          } else if (currentActivePage === 'admin') {
            window.maps.updateTracker('admin-tracker-map', { lat: activeBooking.pickup_lat, lng: activeBooking.pickup_lng }, activeBooking, { lat, lng }, activeBooking.status, hospitalsCached);
          }
        }
      }
    });

    // 3. Subscribe to Chat messages broadcasts
    window.api.subscribeToBroadcasts('telemetry', 'chat-message', (msg) => {
      if (activeBooking && activeBooking.id === msg.bookingId) {
        chatMessagesLog.push(msg);
        appendChatBubbleToDOM(msg);
      }
    });
  }

  // Re-trigger visual layout updates
  function triggerDashboardsReRender() {
    if (isSplitSimMode) {
      renderSplitSimulatorGrid();
    } else {
      switchPage(currentActivePage);
    }
  }

  // Renders chat bubble dynamic element
  function appendChatBubbleToDOM(msg) {
    const list = document.querySelector('.chat-messages');
    if (!list) return;

    // Check if message is already appended
    if (list.querySelector(`[data-msg-id="${msg.id}"]`)) return;

    const sessionUser = window.api.getCurrentUser();
    const isSelf = msg.sender === sessionUser.name;

    const div = document.createElement('div');
    div.setAttribute('data-msg-id', msg.id);
    div.className = `chat-bubble ${isSelf ? 'chat-bubble-patient' : 'chat-bubble-driver'}`;
    div.innerHTML = `
      <div class="chat-bubble-sender">${isSelf ? 'You' : msg.sender}</div>
      <div>${msg.text}</div>
    `;
    list.appendChild(div);
    list.scrollTop = list.scrollHeight;
  }

  // Form field controller on Role choices
  function handleAuthRoleChange(role) {
    const isRegister = document.getElementById('auth-name-group').style.display !== 'none';
    if (!isRegister) return;

    document.getElementById('auth-vehicle-group').style.display = role === 'driver' ? 'flex' : 'none';
    document.getElementById('auth-hospital-group').style.display = role === 'hospital' ? 'flex' : 'none';
  }

  function triggerOnboardingTour(role) {
    if (localStorage.getItem(`tour_seen_${role}`)) return;
    localStorage.setItem(`tour_seen_${role}`, 'true');

    const overlay = document.createElement('div');
    overlay.className = 'tour-overlay glass-panel';
    overlay.style.cssText = 'position: fixed; top: 0; left: 0; width: 100vw; height: 100vh; background: rgba(0,0,0,0.85); z-index: 9999; display: flex; justify-content: center; align-items: center; backdrop-filter: blur(8px);';

    let content = '';
    if (role === 'patient') {
      content = `
        <h2 style="color: var(--color-emergency); font-size: 2rem; margin-bottom: 20px;"><i class="fa-solid fa-heart-pulse"></i> Patient Portal Guide</h2>
        <ul style="text-align: left; font-size: 1.1rem; line-height: 1.8; color: #fff; margin-bottom: 30px; padding-left: 20px;">
          <li><strong style="color: var(--color-emergency);">SOS Trigger:</strong> Instantly calls an ambulance to your exact GPS location.</li>
          <li><strong style="color: var(--color-medical);">Live Tracking:</strong> Watch your assigned ambulance arrive in real-time on the map.</li>
          <li><strong style="color: var(--color-warning);">Live Chat:</strong> Communicate directly with your driver while they are en route.</li>
          <li><strong style="color: #00d2ff;">Vitals Telemetry:</strong> System auto-transmits your emergency type to the hospital.</li>
        </ul>
      `;
    } else if (role === 'driver') {
      content = `
        <h2 style="color: var(--color-warning); font-size: 2rem; margin-bottom: 20px;"><i class="fa-solid fa-truck-medical"></i> Driver Cabin Guide</h2>
        <ul style="text-align: left; font-size: 1.1rem; line-height: 1.8; color: #fff; margin-bottom: 30px; padding-left: 20px;">
          <li><strong style="color: var(--color-warning);">Dispatch Alerts:</strong> You will hear a siren and see a red flashing alert when an SOS is triggered nearby.</li>
          <li><strong style="color: #00d2ff;">Route Map:</strong> Follow the blue GPS route to the patient, then to the hospital.</li>
          <li><strong style="color: var(--color-emergency);">Status Controls:</strong> Mark yourself as 'Arrived' or 'Completed' using the action buttons.</li>
          <li><strong style="color: var(--color-medical);">Simulation:</strong> Use the "Simulate GPS Drive" button to mock driving along the route!</li>
        </ul>
      `;
    } else if (role === 'hospital') {
      content = `
        <h2 style="color: var(--color-medical); font-size: 2rem; margin-bottom: 20px;"><i class="fa-solid fa-hospital"></i> Hospital Desk Guide</h2>
        <ul style="text-align: left; font-size: 1.1rem; line-height: 1.8; color: #fff; margin-bottom: 30px; padding-left: 20px;">
          <li><strong style="color: var(--color-medical);">Trauma Bays:</strong> Monitor live ETA of incoming critical patients.</li>
          <li><strong style="color: var(--color-emergency);">Live Vitals:</strong> Watch incoming patient ECG/Heart Rate streams in real-time.</li>
          <li><strong style="color: #00d2ff;">Accept/Reject:</strong> Acknowledge incoming ambulances so they know a bed is ready.</li>
          <li><strong style="color: var(--color-warning);">Map Radar:</strong> See all inbound ambulances on the radar map.</li>
        </ul>
      `;
    } else if (role === 'admin') {
      content = `
        <h2 style="color: #00d2ff; font-size: 2rem; margin-bottom: 20px;"><i class="fa-solid fa-shield-halved"></i> System Admin Guide</h2>
        <ul style="text-align: left; font-size: 1.1rem; line-height: 1.8; color: #fff; margin-bottom: 30px; padding-left: 20px;">
          <li><strong style="color: #00d2ff;">Global Map:</strong> View the live position of EVERY ambulance in the city.</li>
          <li><strong style="color: var(--color-warning);">Fleet Status:</strong> Monitor which drivers are idle vs busy.</li>
          <li><strong style="color: var(--color-medical);">Hospital Loads:</strong> Track bed availability across all registered hospitals.</li>
          <li><strong style="color: var(--color-emergency);">Incident Logs:</strong> Review past and present emergency bookings.</li>
        </ul>
      `;
    }

    overlay.innerHTML = `
      <div style="background: rgba(10,15,30,0.95); border: 1px solid var(--border-glass); padding: 40px; border-radius: 16px; max-width: 600px; text-align: center; box-shadow: 0 0 50px rgba(0,0,0,0.8);">
        ${content}
        <button id="close-tour-btn" class="btn-primary" style="width: 100%; font-size: 1.1rem; padding: 12px;">Understood, Let's Go!</button>
      </div>
    `;

    document.body.appendChild(overlay);
    
    document.getElementById('close-tour-btn').addEventListener('click', () => {
      overlay.style.opacity = '0';
      overlay.style.transition = 'opacity 0.4s ease';
      setTimeout(() => overlay.remove(), 400);
    });
  }

  // Page Routing manager
  async function switchPage(pageId) {
    currentActivePage = pageId;
    
    // Hide all view section cards
    document.querySelectorAll('#single-page-viewport > section').forEach(sec => {
      sec.style.display = 'none';
    });

    // Remove active markers in navbar
    document.querySelectorAll('.nav-links > .nav-item').forEach(link => {
      link.classList.remove('active');
    });

    // Sync bookings session state
    await syncActiveBooking();

    // Renders matching dashboard
    if (pageId === 'home') {
      document.getElementById('view-home').style.display = 'block';
      document.getElementById('nav-overview-btn').classList.add('active');
      
      // Update active sirens counter
      try {
        const bookings = await window.api.fetchBookings();
        const activeCount = bookings.filter(b => ['pending', 'accepted', 'arrived', 'enroute'].includes(b.status)).length;
        document.getElementById('home-stat-active-sirens').innerText = `${activeCount} Active`;
      } catch(e) {}
      
    } else if (pageId === 'support') {
      document.getElementById('view-support').style.display = 'block';
      document.getElementById('nav-hotlines-btn').classList.add('active');
    } else if (pageId === 'auth') {
      document.getElementById('view-auth').style.display = 'block';
    } else if (pageId === 'patient') {
      document.getElementById('view-patient').style.display = 'block';
      document.getElementById('nav-dashboard-btn').classList.add('active');
      renderPatientView(document.getElementById('patient-dashboard-viewport'));
    } else if (pageId === 'driver') {
      document.getElementById('view-driver').style.display = 'block';
      document.getElementById('nav-dashboard-btn').classList.add('active');
      renderDriverView(document.getElementById('driver-dashboard-viewport'));
    } else if (pageId === 'hospital') {
      document.getElementById('view-hospital').style.display = 'block';
      document.getElementById('nav-dashboard-btn').classList.add('active');
      renderHospitalView(document.getElementById('hospital-dashboard-viewport'));
    } else if (pageId === 'admin') {
      document.getElementById('view-admin').style.display = 'block';
      document.getElementById('nav-dashboard-btn').classList.add('active');
      renderAdminView(document.getElementById('admin-dashboard-viewport'));
    }

    if (['patient', 'driver', 'hospital', 'admin'].includes(pageId)) {
      triggerOnboardingTour(pageId);
    }
  }

  function showAuthPage(role) {
    document.getElementById('auth-role-select').value = role;
    handleAuthRoleChange(role);
    switchPage('auth');
  }

  // Redraws Header buttons based on operational profiles
  function updateHeaderNavigation() {
    const navLogin = document.getElementById('nav-login-btn');
    const navDash = document.getElementById('nav-dashboard-btn');
    const logoutBtn = document.getElementById('logout-btn');
    const toggleSim = document.getElementById('toggle-sim-btn');

    if (currentUser) {
      navLogin.style.display = 'none';
      navDash.style.display = 'inline-flex';
      logoutBtn.style.display = 'inline-flex';
      toggleSim.style.display = 'inline-flex';
      
      navDash.innerText = `${currentUser.role === 'admin' ? 'Command' : currentUser.role.toUpperCase()} Console`;
    } else {
      navLogin.style.display = 'inline-flex';
      navDash.style.display = 'none';
      logoutBtn.style.display = 'none';
      toggleSim.style.display = 'none';
    }
  }

  // ==========================================
  // 1. PATIENT DASHBOARD RENDER LOGIC
  // ==========================================
  function renderPatientView(container) {
    if (!activeBooking) {
      // STATE A: SOS TRIGGER BUTTON
      container.innerHTML = `
        <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 32px; align-items: center;">
          <div style="display: flex; flex-direction: column; gap: 24px;">
            <div>
              <span class="badge badge-critical" style="margin-bottom: 8px;">Emergency Dispatch Ready</span>
              <h1 style="font-size: 2.5rem; font-weight: 900; line-height: 1.1; display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
                One-Click SOS Emergency System
                <span class="info-tooltip-wrapper">
                  <i class="fa-solid fa-circle-question" style="font-size: 1.2rem;"></i>
                  <span class="info-tooltip-text">Double-tap the red SOS button to request immediate emergency dispatches. Geolocation will lock your exact coordinates.</span>
                </span>
              </h1>
              <p style="color: var(--text-secondary); margin-top: 8px;">
                Critical distress? Select the priority incident nature below and hit the button. System will lock coordinates and route response sirens immediately.
              </p>
            </div>

            <!-- Patient tab nav -->
            <div style="display: flex; border-bottom: 1px solid var(--border-glass); margin-bottom: 20px;">
              <button class="pat-tab-btn" data-tab="tab-pat-sos" style="padding: 10px 20px; background: none; border: none; color: #fff; font-weight: 800; cursor: pointer; font-size: 0.9rem; border-bottom: 2px solid var(--color-emergency);">🆘 SOS Emergency</button>
              <button class="pat-tab-btn" data-tab="tab-pat-booking" style="padding: 10px 20px; background: none; border: none; color: var(--text-secondary); font-weight: 800; cursor: pointer; font-size: 0.9rem;">🚑 Book Ambulance</button>
              <button class="pat-tab-btn" data-tab="tab-pat-history" style="padding: 10px 20px; background: none; border: none; color: var(--text-secondary); font-weight: 800; cursor: pointer; font-size: 0.9rem;">📋 History</button>
            </div>

            <!-- SOS Panel -->
            <div class="pat-tab-content tab-pat-sos">
            <div>
              <label class="input-label">Select Incident Nature</label>
              <div class="emergency-picker">
                <div class="picker-option selected" data-type="Cardiac Arrest" data-priority="critical">
                  <i class="fa-solid fa-heart-crack"  style="color: var(--color-emergency); width: 22px; height: 22px;"></i>
                  <div>Cardiac Arrest</div>
                  <div style="font-size: 0.65rem; color: var(--text-muted); font-weight: 400; margin-top: 2px;">Arrhythmia complications</div>
                </div>
                <div class="picker-option" data-type="Road Accident" data-priority="critical">
                  <i class="fa-solid fa-triangle-exclamation"  style="width: 22px; height: 22px;"></i>
                  <div>Road accident</div>
                  <div style="font-size: 0.65rem; color: var(--text-muted); font-weight: 400; margin-top: 2px;">Severe collision trauma</div>
                </div>
                <div class="picker-option" data-type="Severe Stroke" data-priority="severe">
                  <i class="fa-solid fa-heart-pulse"  style="width: 22px; height: 22px;"></i>
                  <div>Stroke crisis</div>
                  <div style="font-size: 0.65rem; color: var(--text-muted); font-weight: 400; margin-top: 2px;">Acute neurological block</div>
                </div>
              </div>
            </div>
          </div>

          <div class="glass-panel sos-button-wrapper" style="position: relative; min-height: 360px;">
            <div style="position: relative; display: flex; align-items: center; justify-content: center; height: 220px; width: 220px;">
              <div class="sos-loading-ripple" id="sos-ripple-anim" style="display: none;"></div>
              <button class="sos-trigger-btn" id="sos-trigger-btn">
                <i class="fa-solid fa-triangle-exclamation"  style="width: 48px; height: 48px;"></i>
                <span id="sos-btn-label">TRIGGER SOS</span>
              </button>
            </div>
            <p style="font-size: 0.8rem; color: var(--text-secondary); font-weight: 500;">
              WARNING: Double-tap will initiate immediate response sirens.
            </p>
          </div>
        </div>
        </div>

        <!-- Ambulance Booking Form Panel -->
        <div class="pat-tab-content tab-pat-booking" style="display: none;">
          <div class="glass-panel" style="padding: 28px; max-width: 680px;">
            <h2 style="font-size: 1.4rem; font-weight: 800; margin-bottom: 6px;">&#x1F691; Book an Ambulance</h2>
            <p style="color: var(--text-secondary); font-size: 0.85rem; margin-bottom: 24px;">
              Schedule a non-emergency transfer or request immediate pickup. Fill out the form below.
            </p>
            <form id="ambulance-booking-form">
              <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 16px;">
                <div class="input-group">
                  <label class="input-label">Ambulance Type</label>
                  <select class="input-field" id="booking-amb-type">
                    <option value="basic">Basic Life Support (BLS)</option>
                    <option value="als">Advanced Life Support (ALS)</option>
                    <option value="icu">Mobile ICU Unit</option>
                    <option value="neonatal">Neonatal Ambulance</option>
                    <option value="air">Air Ambulance (Helicopter)</option>
                  </select>
                </div>
                <div class="input-group">
                  <label class="input-label">Booking Type</label>
                  <select class="input-field" id="booking-type-select">
                    <option value="instant">Instant (Now)</option>
                    <option value="scheduled">Scheduled (Future)</option>
                  </select>
                </div>
              </div>
              <div class="input-group" id="booking-schedule-time-group" style="display:none;">
                <label class="input-label">Scheduled Date &amp; Time</label>
                <input type="datetime-local" class="input-field" id="booking-scheduled-at" />
              </div>
              <div class="input-group">
                <label class="input-label">Pickup Location</label>
                <input type="text" class="input-field" id="booking-pickup" placeholder="e.g. 123 Main St, New York" />
              </div>
              <div class="input-group">
                <label class="input-label">Destination Hospital</label>
                <select class="input-field" id="booking-destination-hospital">
                  ${hospitalsCached.map(h => `<option value="${h.id}">${h.name}</option>`).join('')}
                </select>
              </div>
              <div class="input-group">
                <label class="input-label">Emergency Notes (optional)</label>
                <textarea class="input-field" id="booking-notes" rows="3" style="resize:none;" placeholder="Describe any pre-existing conditions, medication, or special requirements..."></textarea>
              </div>
              <button type="submit" class="btn-primary" style="width:100%; margin-top: 8px;">
                <i class="fa-solid fa-truck-medical"></i> Confirm Ambulance Booking
              </button>
            </form>
          </div>
        </div>

        <!-- History Tab Panel -->
        <div class="pat-tab-content tab-pat-history" style="display: none;">
          <div class="glass-panel" style="padding: 28px;">
            <h2 style="font-size: 1.4rem; font-weight: 800; margin-bottom: 20px;">&#x1F4CB; My Emergency History</h2>
            <div style="display: flex; flex-direction: column; gap: 12px;">
              ${[
                { date: '2025-05-22 08:14', type: 'Cardiac Arrest', status: 'completed', hospital: 'Metro General Trauma Center', eta: '6 mins', driver: 'Marcus Brody' },
                { date: '2025-04-10 14:30', type: 'Road Accident', status: 'completed', hospital: 'City Hope Emergency Hospital', eta: '9 mins', driver: 'Elena Vasquez' },
                { date: '2025-02-01 19:05', type: 'Severe Stroke', status: 'cancelled', hospital: 'Mercy Cardiovascular Center', eta: 'N/A', driver: 'N/A' }
              ].map(rec => `
                <div class="glass-panel" style="padding: 16px; border-left: 3px solid ${rec.status === 'completed' ? 'var(--color-success)' : 'var(--color-emergency)'}; display: flex; flex-direction: column; gap: 8px;">
                  <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px;">
                    <div style="font-weight: 700; font-size: 1rem;">${rec.type}</div>
                    <span class="badge ${rec.status === 'completed' ? 'badge-success' : 'badge-critical'}">${rec.status.toUpperCase()}</span>
                  </div>
                  <div style="font-size: 0.78rem; color: var(--text-secondary);">&#x1F4C5; ${rec.date} &nbsp;|&nbsp; &#x1F3E5; ${rec.hospital}</div>
                  <div style="font-size: 0.78rem; color: var(--text-secondary);">&#x1F691; Driver: ${rec.driver} &nbsp;|&nbsp; &#x23F1; ETA: ${rec.eta}</div>
                </div>
              `).join('')}
            </div>
          </div>
        </div>
      `;

      // Tab switching for the patient home (SOS vs Booking vs History)
      const patTabs = container.querySelectorAll('.pat-tab-btn');
      const patContents = container.querySelectorAll('.pat-tab-content');
      patTabs.forEach(btn => {
        btn.addEventListener('click', () => {
          patTabs.forEach(b => { b.style.borderBottom = 'none'; b.style.color = 'var(--text-secondary)'; });
          patContents.forEach(c => c.style.display = 'none');
          btn.style.borderBottom = '2px solid var(--color-emergency)';
          btn.style.color = '#fff';
          container.querySelector('.' + btn.dataset.tab).style.display = 'block';
        });
      });

      // Booking form: show/hide scheduled time picker
      const bookTypeSelect = container.querySelector('#booking-type-select');
      if (bookTypeSelect) {
        bookTypeSelect.addEventListener('change', () => {
          const group = container.querySelector('#booking-schedule-time-group');
          if (group) group.style.display = bookTypeSelect.value === 'scheduled' ? 'block' : 'none';
        });
      }

      // Booking form submit
      const bookingForm = container.querySelector('#ambulance-booking-form');
      if (bookingForm) {
        bookingForm.addEventListener('submit', async (e) => {
          e.preventDefault();
          const ambType = container.querySelector('#booking-amb-type')?.value;
          const pickup = container.querySelector('#booking-pickup')?.value.trim();
          const notes = container.querySelector('#booking-notes')?.value.trim();
          const bookType = container.querySelector('#booking-type-select')?.value;
          const schedAt = container.querySelector('#booking-scheduled-at')?.value;

          if (!pickup) { window.showToast('Missing Info', 'Please enter a pickup location.', 'error'); return; }

          try {
            // Generate some random nearby coordinates to simulate the GPS location of the pickup address
            let lat = 40.7306 + (Math.random() - 0.5) * 0.03;
            let lng = -73.9352 + (Math.random() - 0.5) * 0.03;
            try {
              const hosps = await window.api.fetchHospitals();
              if (hosps && hosps.length > 0) {
                  const randomHosp = hosps[Math.floor(Math.random() * hosps.length)];
                  lat = randomHosp.lat + (Math.random() - 0.5) * 0.02;
                  lng = randomHosp.lng + (Math.random() - 0.5) * 0.02;
              }
            } catch(e){}

            // Call Supabase API to create the booking
            activeBooking = await window.api.createSOS({
              pickupLocation: { lat, lng },
              emergencyType: ambType === 'als' ? 'Advanced Life Support' : 'Basic Transport',
              priority: bookType === 'scheduled' ? 'medium' : 'high'
            });

            // Set system chat logs
            chatMessagesLog = [
              { id: 'msg_sys_1', sender: 'System Operator', text: `Ambulance booking received. ${notes ? 'Notes: ' + notes : ''}`, timestamp: new Date().toISOString() }
            ];

            window.showToast('Booking Confirmed', `${ambType.toUpperCase()} ambulance ${bookType === 'scheduled' ? 'scheduled for ' + schedAt : 'dispatched immediately'}. ${notes ? 'Notes received.' : ''}`, 'success');
            window.speak(`Ambulance booking confirmed. ${ambType} ambulance is on the way.`);
            bookingForm.reset();

            // Re-render the patient dashboard to show the active tracking state
            triggerDashboardsReRender();
          } catch(err) {
            window.showToast('Booking Error', err.message, 'error');
          }
        });
      }


      const chips = container.querySelectorAll('.picker-option');
      let selectedType = 'Cardiac Arrest';
      let selectedPriority = 'critical';

      chips.forEach(chip => {
        chip.addEventListener('click', () => {
          chips.forEach(c => c.classList.remove('selected'));
          chip.classList.add('selected');
          selectedType = chip.getAttribute('data-type');
          selectedPriority = chip.getAttribute('data-priority');
        });
      });

      // SOS Trigger button handler
      container.querySelector('#sos-trigger-btn').addEventListener('click', async () => {
        document.getElementById('sos-ripple-anim').style.display = 'block';
        document.getElementById('sos-btn-label').innerText = 'SOS CALL...';
        
        // Pick a random hospital as base and add offset to pick a different closest hospital dynamically
        let lat = 40.7306 + (Math.random() - 0.5) * 0.03;
        let lng = -73.9352 + (Math.random() - 0.5) * 0.03;
        try {
            const hosps = await window.api.fetchHospitals();
            if (hosps && hosps.length > 0) {
                const randomHosp = hosps[Math.floor(Math.random() * hosps.length)];
                lat = randomHosp.lat + (Math.random() - 0.5) * 0.02;
                lng = randomHosp.lng + (Math.random() - 0.5) * 0.02;
            }
        } catch(e){}

        const triggerCreate = async (coords) => {
          try {
            activeBooking = await window.api.createSOS({
              pickupLocation: coords,
              emergencyType: selectedType,
              priority: selectedPriority
            });
            
            // Seat chat values
            chatMessagesLog = [
              { id: 'msg_sys_1', sender: 'System Operator', text: 'Emergency SOS received. Locating nearest response ambulance fleet...', timestamp: new Date().toISOString() }
            ];

            // Re-render
            triggerDashboardsReRender();
          } catch (err) {
            window.showToast("Dispatch Error", err.message, "error");
          }
        };

        const triggerFallbackGPS = async () => {
          try {
            if (window.showToast) window.showToast("GPS Setup", "Hardware GPS denied/failed. Locating via Network IP...", "info");
            const res = await fetch('https://ipapi.co/json/');
            const data = await res.json();
            if (data.latitude && data.longitude) {
              console.log("IP-based GPS Location acquired:", data.latitude, data.longitude);
              triggerCreate({ lat: data.latitude, lng: data.longitude });
              return;
            }
          } catch (e) {
            console.warn("IP GPS failed", e);
          }
          if (window.showToast) window.showToast("GPS Warning", "Could not lock any location. Using Manhattan emergency fallback.", "warning");
          triggerCreate({ lat, lng });
        };

        if (navigator.geolocation) {
          navigator.geolocation.getCurrentPosition(
            (pos) => {
              console.log("GPS Location acquired successfully:", pos.coords.latitude, pos.coords.longitude);
              triggerCreate({ lat: pos.coords.latitude, lng: pos.coords.longitude });
            },
            (err) => {
              console.warn("Hardware GPS failed, using IP fallback:", err.message);
              triggerFallbackGPS();
            },
            { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
          );
        } else {
          triggerFallbackGPS();
        }
      });

    } else {
      // STATE B: LIVE TRANSIT MONITOR
      const mapId = isSplitSimMode ? 'sim-patient-tracker-map' : 'patient-tracker-map';
      
      container.innerHTML = `
        <div class="dashboard-grid">
          <div class="dashboard-sidebar">
            
            <div class="glass-panel" style="padding: 24px; display: flex; flex-direction: column; gap: 16px;">
              <div style="display: flex; justify-content: space-between; align-items: center;">
                <h2 style="font-size: 1.25rem; font-weight: 800;">Incident Hub</h2>
                <span class="badge badge-critical">${activeBooking.priority} priority</span>
              </div>

              <div class="glass-panel-neon-red" style="padding: 12px 16px; border-radius: 10px;">
                <div style="font-size: 0.7rem; color: var(--text-secondary); text-transform: uppercase; font-weight: 700;">Operational Status</div>
                <div style="font-size: 1.15rem; font-weight: 900; color: var(--color-emergency); margin-top: 4px; text-transform: uppercase; letter-spacing: 0.5px;">
                  ${activeBooking.status === 'pending' ? 'Searching Fleet...' : 
                    activeBooking.status === 'accepted' ? 'Ambulance Dispatched' : 
                    activeBooking.status === 'arrived' ? 'Ambulance Arrived' : 
                    activeBooking.status === 'enroute' ? 'En Route to Bay' : 
                    activeBooking.status}
                </div>
              </div>

              <!-- Driver details block -->
              <div style="padding: 12px 0; border-top: 1px solid var(--border-glass);" id="patient-view-driver-card">
                ${activeBooking.status !== 'pending' ? `
                  <div style="display: flex; align-items: center; gap: 12px;">
                    <div style="width: 40px; height: 40px; border-radius: 50%; background: rgba(255, 149, 0, 0.1); color: var(--color-warning); display: flex; align-items: center; justify-content: center;">
                      <i class="fa-solid fa-truck-medical" ></i>
                    </div>
                    <div>
                      <div style="font-weight: 700; font-size: 0.95rem;">${activeBooking.driver_name || 'Marcus Brody'}</div>
                      <div style="font-size: 0.72rem; color: var(--text-secondary);">
                        Vehicle: <strong>${activeBooking.driver_vehicle || 'AMB-NYC-402'}</strong> • ★ 4.9
                      </div>
                    </div>
                  </div>
                ` : `
                  <div style="text-align: center; font-size: 0.8rem; color: var(--text-secondary);">
                    🔄 Securing closest tactical ambulance...
                  </div>
                `}
              </div>

              <!-- Hospital details block -->
              <div style="padding: 12px 0; border-top: 1px solid var(--border-glass);">
                <div style="display: flex; align-items: center; gap: 12px;">
                  <div style="width: 40px; height: 40px; border-radius: 50%; background: rgba(52, 199, 89, 0.1); color: var(--color-success); display: flex; align-items: center; justify-content: center;">
                    <i class="fa-solid fa-hospital" ></i>
                  </div>
                  <div>
                    <div style="font-weight: 700; font-size: 0.95rem;">${activeBooking.hospital_name}</div>
                    <div style="font-size: 0.72rem; color: var(--text-secondary);">
                      Hospital Bay: <strong>Trauma Allocated</strong>
                    </div>
                  </div>
                </div>
              </div>

              <div style="display: flex; justify-content: space-between; padding-top: 12px; border-top: 1px solid var(--border-glass); font-size: 0.88rem;">
                <span style="color: var(--text-secondary);">Estimated ETA:</span>
                <strong style="color: var(--color-medical);">${activeBooking.eta > 0 ? `${activeBooking.eta} Mins` : 'ARRIVED'}</strong>
              </div>

              <button class="btn-secondary" id="patient-abort-sos-btn" style="width: 100%; border-color: rgba(255, 59, 48, 0.2); color: var(--color-emergency); background: rgba(255, 59, 48, 0.02);">
                Abort SOS Callout
              </button>
            </div>

            <!-- Vitals Telemetry board -->
            <div class="glass-panel" style="padding: 24px; display: flex; flex-direction: column; gap: 16px;">
              <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px;">
                <h3 style="font-size: 1.05rem; font-weight: 800; display: flex; align-items: center; gap: 8px;">
                  <i class="fa-solid fa-heart-pulse"  style="color: var(--color-medical);"></i> Telemetry Vital HUD
                  <span class="info-tooltip-wrapper">
                    <i class="fa-solid fa-circle-question" style="font-size: 0.88rem;"></i>
                    <span class="info-tooltip-text">Live clinical telemetry feed streaming heart rate, oxygen levels, and blood pressure directly to assigned ambulances and hospitals.</span>
                  </span>
                </h3>
                <span style="width: 8px; height: 8px; border-radius: 50%; background: var(--color-success); display: inline-block;" class="logo-siren"></span>
              </div>

              <div style="height: 60px; width: 100%; overflow: hidden;">
                <svg id="${mapId}-ecg-wave" style="width: 100%; height: 100%; background: rgba(0,0,0,0.1); border-radius: 8px;"></svg>
              </div>

              <div style="display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 12px; text-align: center;">
                <div class="glass-panel" style="padding: 10px; background: rgba(255, 255, 255, 0.01);">
                  <div style="font-size: 0.65rem; color: var(--text-secondary); text-transform: uppercase; font-weight: 700;">Heart Rate</div>
                  <div style="font-size: 1.3rem; font-weight: 900; color: var(--color-emergency);" id="patient-vitals-bpm">82</div>
                  <div style="font-size: 0.6rem; color: var(--text-muted);">BPM</div>
                </div>
                <div class="glass-panel" style="padding: 10px; background: rgba(255, 255, 255, 0.01);">
                  <div style="font-size: 0.65rem; color: var(--text-secondary); text-transform: uppercase; font-weight: 700;">SpO2</div>
                  <div style="font-size: 1.3rem; font-weight: 900; color: var(--color-medical);" id="patient-vitals-spo2">98%</div>
                  <div style="font-size: 0.6rem; color: var(--text-muted);">Oxygen</div>
                </div>
                <div class="glass-panel" style="padding: 10px; background: rgba(255, 255, 255, 0.01);">
                  <div style="font-size: 0.65rem; color: var(--text-secondary); text-transform: uppercase; font-weight: 700;">Blood Pres</div>
                  <div style="font-size: 0.95rem; font-weight: 900; color: var(--color-success); margin: 6px 0;" id="patient-vitals-bp">120/80</div>
                  <div style="font-size: 0.6rem; color: var(--text-muted);">SYS/DIA</div>
                </div>
              </div>
            </div>

          </div>

          <div class="dashboard-main">
            <!-- Map Container -->
            <div class="map-container-wrapper" id="${mapId}"></div>

            <!-- Chat Drawer -->
            ${activeBooking.status !== 'pending' ? `
              <div class="chat-component">
                <div class="chat-header">
                  <i class="fa-solid fa-message"  style="color: var(--color-medical); width: 16px; height: 16px;"></i>
                  <span>Ambulance Comms Terminal</span>
                </div>
                <div class="chat-messages" id="patient-chat-messages-box"></div>
                <form class="chat-input-row" id="patient-chat-form">
                  <input type="text" class="chat-input" id="patient-chat-input" placeholder="Type urgent text transmission..." />
                  <button type="submit" class="chat-send-btn"><i class="fa-solid fa-paper-plane"  style="width: 16px; height: 16px;"></i></button>
                </form>
              </div>
            ` : ''}
          </div>
        </div>
      `;

      // Cancel SOS button click listener
      container.querySelector('#patient-abort-sos-btn').addEventListener('click', async () => {
        if (!confirm('Are you absolutely sure you want to cancel this emergency SOS?')) return;
        try {
          await window.api.updateBookingStatus(activeBooking.id, 'cancelled');
          activeBooking = null;
          triggerDashboardsReRender();
        } catch(e) {
          console.error(e);
        }
      });

      // Render Leaflet Map instance
      setTimeout(() => {
        const mapDiv = document.getElementById(mapId);
        if (mapDiv) {
          const map = window.maps.initMap(mapDiv, mapId);
          window.maps.updateTracker(mapId, { lat: activeBooking.pickup_lat, lng: activeBooking.pickup_lng }, activeBooking, { lat: activeBooking.driver_lat, lng: activeBooking.driver_lng }, activeBooking.status, hospitalsCached);
        }
      }, 100);

      // Start ECG cardiac animations
      setTimeout(() => {
        window.telemetry.startECG(`${mapId}-ecg-wave`, activeBooking.vitals?.heartRate || 82);
        
        // Start organic fluctuations
        window.telemetry.startVitalsMonitor(vitals => {
          const bpmEl = document.getElementById('patient-vitals-bpm');
          const spo2El = document.getElementById('patient-vitals-spo2');
          const bpEl = document.getElementById('patient-vitals-bp');
          
          if (bpmEl) bpmEl.innerText = vitals.heartRate;
          if (spo2El) spo2El.innerText = `${vitals.oxygenLevel}%`;
          if (bpEl) bpEl.innerText = vitals.bloodPressure;

          // Sync fluctuations into booking vitals payload
          if (activeBooking) {
            activeBooking.vitals = vitals;
          }
        });
      }, 200);

      // Seed chat bubbles logs
      setTimeout(() => {
        const chatBox = document.getElementById('patient-chat-messages-box');
        if (chatBox) {
          chatMessagesLog.forEach(msg => appendChatBubbleToDOM(msg));
        }

        const chatForm = document.getElementById('patient-chat-form');
        if (chatForm) {
          chatForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const input = document.getElementById('patient-chat-input');
            const txt = input.value.trim();
            if (!txt) return;

            const sessionUser = window.api.getCurrentUser();
            const patientName = sessionUser ? sessionUser.name : 'Patient';

            try {
              const msg = await window.api.sendMessage(activeBooking.id, patientName, txt);
              appendChatBubbleToDOM(msg);
              input.value = '';

              // Driver sandbox auto-replies for fidelity!
              if (window.isSandboxMode) {
                setTimeout(() => {
                  const driverReplies = [
                    "Siren alert active. GPS route is fully locked, driving fast!",
                    "Holding tight on the wheel. Turning onto your avenue in 60 seconds!",
                    "Copy that, holding high-fidelity trauma beds ready in the cabin!"
                  ];
                  const replyText = driverReplies[Math.floor(Math.random() * driverReplies.length)];
                  const mockDriverReply = {
                    id: `msg_driver_${Math.random().toString(36).substr(2, 9)}`,
                    bookingId: activeBooking.id,
                    sender: activeBooking.driver_name || 'Ambulance Driver',
                    text: replyText,
                    timestamp: new Date().toISOString()
                  };
                  chatMessagesLog.push(mockDriverReply);
                  appendChatBubbleToDOM(mockDriverReply);
                }, 1800);
              }
            } catch(e) {
              console.error(e);
            }
          });
        }
      }, 100);
    }
  }

  // ==========================================
  // 2. DRIVER DASHBOARD RENDER LOGIC
  // ==========================================
  function renderDriverView(container) {
    const mapId = isSplitSimMode ? 'sim-driver-tracker-map' : 'driver-tracker-map';
    const driverProfile = window.api.getCurrentUser() || { name: 'Marcus Brody', role: 'driver', vehicle_number: 'AMB-NYC-402', rating: 4.9, id: 'usr_driver_1', lat: 40.7484, lng: -73.9857 };

    container.innerHTML = `
      <div class="dashboard-grid">
        <div class="dashboard-sidebar">
          
          <div class="glass-panel" style="padding: 24px; display: flex; flex-direction: column; gap: 16px;">
            <div style="display: flex; justify-content: space-between; align-items: center;">
              <h2 style="font-size: 1.25rem; font-weight: 800;">Driver Console</h2>
              <span class="badge badge-success" id="driver-online-badge">Online</span>
            </div>

            <div style="display: flex; align-items: center; gap: 12px; padding: 12px 0; border-top: 1px solid var(--border-glass);">
              <div style="width: 40px; height: 40px; border-radius: 50%; background: rgba(0, 210, 255, 0.1); color: var(--color-medical); display: flex; align-items: center; justify-content: center;">
                <i class="fa-solid fa-truck-medical" ></i>
              </div>
              <div>
                <div style="font-weight: 700; font-size: 0.95rem;">${driverProfile.name}</div>
                <div style="font-size: 0.72rem; color: var(--text-secondary);">
                  Vehicle: <strong>${driverProfile.vehicle_number}</strong> &bull; &#9733; ${driverProfile.rating || 4.9}
                </div>
              </div>
            </div>

            <!-- Online / Offline Toggle -->
            <div style="display: flex; align-items: center; justify-content: space-between; padding: 12px 16px; background: rgba(255,255,255,0.02); border-radius: 10px; border: 1px solid var(--border-glass);">
              <div>
                <div style="font-weight: 700; font-size: 0.88rem;">Availability Status</div>
                <div style="font-size: 0.72rem; color: var(--text-secondary);">Toggle to accept new dispatches</div>
              </div>
              <label style="position: relative; display: inline-block; width: 52px; height: 28px; cursor: pointer;">
                <input type="checkbox" id="driver-online-toggle" checked style="opacity:0; width:0; height:0;">
                <span id="driver-toggle-slider" style="position: absolute; inset: 0; background: var(--color-success); border-radius: 28px; transition: 0.3s;">
                  <span style="position: absolute; left: 4px; bottom: 4px; width: 20px; height: 20px; background: #fff; border-radius: 50%; transition: 0.3s;" id="driver-toggle-knob"></span>
                </span>
              </label>
            </div>

            <!-- Driver Stats Row -->
            <div style="display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 8px; text-align: center;">
              <div style="background: rgba(255,255,255,0.02); border: 1px solid var(--border-glass); border-radius: 8px; padding: 10px;">
                <div style="font-size: 1.2rem; font-weight: 900; color: var(--color-success);">47</div>
                <div style="font-size: 0.6rem; color: var(--text-muted); text-transform: uppercase; font-weight: 700;">Trips Done</div>
              </div>
              <div style="background: rgba(255,255,255,0.02); border: 1px solid var(--border-glass); border-radius: 8px; padding: 10px;">
                <div style="font-size: 1.2rem; font-weight: 900; color: var(--color-medical);">${driverProfile.rating || 4.9}</div>
                <div style="font-size: 0.6rem; color: var(--text-muted); text-transform: uppercase; font-weight: 700;">Avg Rating</div>
              </div>
              <div style="background: rgba(255,255,255,0.02); border: 1px solid var(--border-glass); border-radius: 8px; padding: 10px;">
                <div style="font-size: 1.2rem; font-weight: 900; color: var(--color-warning);">98%</div>
                <div style="font-size: 0.6rem; color: var(--text-muted); text-transform: uppercase; font-weight: 700;">On-Time</div>
              </div>
            </div>

            <!-- Driver Tab Nav -->
            <div style="display: flex; border-bottom: 1px solid var(--border-glass); margin-top: 4px;">
              <button class="drv-tab-btn" data-tab="tab-drv-mission" style="padding: 8px 14px; background: none; border: none; color: #fff; font-weight: 700; cursor: pointer; font-size: 0.82rem; border-bottom: 2px solid var(--color-warning);">&#x1F6A8; Mission</button>
              <button class="drv-tab-btn" data-tab="tab-drv-history" style="padding: 8px 14px; background: none; border: none; color: var(--text-secondary); font-weight: 700; cursor: pointer; font-size: 0.82rem;">&#x1F4CB; History</button>
            </div>
          </div>

          <!-- Mission Tab -->
          <div class="drv-tab-content tab-drv-mission">
          <!-- Active Mission console checklist -->
          <div class="glass-panel" style="padding: 24px; display: flex; flex-direction: column; gap: 16px;" id="driver-mission-card">
            ${activeBooking ? `
              <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px;">
                <h3 style="font-size: 1.05rem; font-weight: 800; display: flex; align-items: center; gap: 6px;">
                  Active Route
                  <span class="info-tooltip-wrapper">
                    <i class="fa-solid fa-circle-question" style="font-size: 0.88rem;"></i>
                    <span class="info-tooltip-text">Follow the dark-themed GPS tracker. Use 'Simulate GPS Drive' to simulate coordinate movements, and advance your checklist status as you travel.</span>
                  </span>
                </h3>
                <span class="badge badge-critical">${activeBooking.status}</span>
              </div>

              <!-- Status advancement control button -->
              <button class="btn-danger" id="driver-status-advance-btn" style="width: 100%; padding: 12px; font-weight: 800;">
                ${activeBooking.status === 'accepted' ? '&#x2714;&#xFE0F; Record Arrival at Patient' : 
                  activeBooking.status === 'arrived' ? '&#x2714;&#xFE0F; Engage Transit to Hospital' : 
                  activeBooking.status === 'enroute' ? '&#x2714;&#xFE0F; Complete Trauma Admission' : 
                  'Complete Dispatch'}
              </button>

              <!-- Simulator GPS coordinates driver -->
              <button class="btn-primary" id="driver-gps-sim-btn" style="width: 100%; font-weight: 800; background: var(--color-medical); color: #06070e;">
                <i class="fa-solid fa-play"  style="width: 16px; height: 16px;"></i>
                <span id="driver-gps-btn-text">Simulate GPS Drive</span>
              </button>

              <div style="font-size: 0.72rem; color: var(--text-muted); text-align: center;">
                &#x1F4A1; Simulates real-time GPS coordinate updates.
              </div>
            ` : `
              <div style="text-align: center; color: var(--text-secondary); font-size: 0.85rem; padding: 20px 0;">
                &#x1F4E1; Standing by. Flashing audible sirens overlay will activate on new incoming bookings.
              </div>
            `}
          </div>
          </div>

          <!-- Trip History Tab -->
          <div class="drv-tab-content tab-drv-history" style="display: none;">
          <div class="glass-panel" style="padding: 20px; display: flex; flex-direction: column; gap: 12px;">
            <h3 style="font-size: 1rem; font-weight: 800;">&#x1F4CB; Trip Log</h3>
            ${[
              { date: '29 May 2025', patient: 'Alex Johnson', type: 'Cardiac Arrest', from: 'Central Park W', to: 'Metro General', time: '7 min', status: 'completed' },
              { date: '27 May 2025', patient: 'Maria Santos', type: 'Road Accident', from: '5th Ave', to: 'City Hope Hospital', time: '9 min', status: 'completed' },
              { date: '22 May 2025', patient: 'James Doe', type: 'Severe Stroke', from: 'Broadway St', to: 'Mercy Center', time: '12 min', status: 'completed' }
            ].map(trip => `
              <div style="padding: 12px; background: rgba(255,255,255,0.02); border: 1px solid var(--border-glass); border-radius: 8px; border-left: 3px solid var(--color-success);">
                <div style="display: flex; justify-content: space-between; flex-wrap: wrap; gap: 4px;">
                  <div style="font-weight: 700; font-size: 0.88rem;">${trip.patient}</div>
                  <span class="badge badge-success" style="font-size: 0.65rem;">+&#x2605;5.0</span>
                </div>
                <div style="font-size: 0.72rem; color: var(--text-secondary); margin-top: 4px;">${trip.type} &bull; ${trip.date}</div>
                <div style="font-size: 0.72rem; color: var(--text-muted);">${trip.from} &#x2192; ${trip.to} &bull; &#x23F1; ${trip.time}</div>
              </div>
            `).join('')}
          </div>
          </div>

          <!-- Cabin vitals feed -->
          ${activeBooking ? `
            <div class="glass-panel" style="padding: 24px; display: flex; flex-direction: column; gap: 16px;">
              <h3 style="font-size: 1rem; font-weight: 800;">Cabin Telemetry Feed</h3>
              <div style="height: 60px; width: 100%;">
                <svg id="${mapId}-ecg-wave" style="width: 100%; height: 100%; background: rgba(0,0,0,0.1); border-radius: 8px;"></svg>
              </div>
            </div>
          ` : ''}

        </div>

        <div class="dashboard-main">
          <!-- Leaflet tracker -->
          <div class="map-container-wrapper" id="${mapId}"></div>

          <!-- Comms drawer -->
          ${activeBooking ? `
            <div class="chat-component">
              <div class="chat-header">
                <i class="fa-solid fa-message"  style="color: var(--color-medical); width: 16px; height: 16px;"></i>
                <span>Patient Comms Drawer</span>
              </div>
              <div class="chat-messages" id="driver-chat-messages-box"></div>
              <form class="chat-input-row" id="driver-chat-form">
                <input type="text" class="chat-input" id="driver-chat-input" placeholder="Type text update to cabin..." />
                <button type="submit" class="chat-send-btn"><i class="fa-solid fa-paper-plane"  style="width: 16px; height: 16px;"></i></button>
              </form>
            </div>
          ` : ''}
        </div>
      </div>
    `;

    // Map Tracker Initialization
    setTimeout(() => {
      const mapDiv = document.getElementById(mapId);
      if (mapDiv) {
        window.maps.initMap(mapDiv, mapId);
        window.maps.updateTracker(mapId, activeBooking ? { lat: activeBooking.pickup_lat, lng: activeBooking.pickup_lng } : null, activeBooking, activeBooking ? { lat: activeBooking.driver_lat, lng: activeBooking.driver_lng } : { lat: driverProfile.lat, lng: driverProfile.lng }, activeBooking ? activeBooking.status : 'pending', hospitalsCached);
      }
    }, 100);

    // Dynamic ECG waveforms
    if (activeBooking) {
      setTimeout(() => {
        window.telemetry.startECG(`${mapId}-ecg-wave`, activeBooking.vitals?.heartRate || 82);
      }, 200);
    }

    // Driver Tab Switching
    setTimeout(() => {
      const drvTabs = container.querySelectorAll('.drv-tab-btn');
      const drvContents = container.querySelectorAll('.drv-tab-content');
      drvTabs.forEach(btn => {
        btn.addEventListener('click', () => {
          drvTabs.forEach(b => { b.style.borderBottom = 'none'; b.style.color = 'var(--text-secondary)'; });
          drvContents.forEach(c => c.style.display = 'none');
          btn.style.borderBottom = '2px solid var(--color-warning)';
          btn.style.color = '#fff';
          container.querySelector('.' + btn.dataset.tab).style.display = 'block';
        });
      });

      // Online/Offline Toggle Logic
      const toggleInput = container.querySelector('#driver-online-toggle');
      const toggleSlider = container.querySelector('#driver-toggle-slider');
      const toggleKnob = container.querySelector('#driver-toggle-knob');
      const onlineBadge = container.querySelector('#driver-online-badge');
      if (toggleInput) {
        toggleInput.addEventListener('change', () => {
          const isOnline = toggleInput.checked;
          toggleSlider.style.background = isOnline ? 'var(--color-success)' : 'var(--color-emergency)';
          toggleKnob.style.transform = isOnline ? 'translateX(24px)' : 'translateX(0)';
          onlineBadge.className = isOnline ? 'badge badge-success' : 'badge badge-critical';
          onlineBadge.innerText = isOnline ? 'Online' : 'Offline';
          window.showToast(
            isOnline ? 'Status: Online' : 'Status: Offline',
            isOnline ? 'You are now accepting emergency dispatches.' : 'You will NOT receive new dispatch requests.',
            isOnline ? 'success' : 'warning'
          );
          window.speak(isOnline ? 'You are now online and accepting dispatches.' : 'You are now offline.');
        });
      }
    }, 100);

    // Status Checklist & GPS Simulation clicks binding
    if (activeBooking) {

      setTimeout(() => {
        // Chat seed
        const chatBox = document.getElementById('driver-chat-messages-box');
        if (chatBox) {
          chatMessagesLog.forEach(msg => appendChatBubbleToDOM(msg));
        }

        const chatForm = document.getElementById('driver-chat-form');
        if (chatForm) {
          chatForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const input = document.getElementById('driver-chat-input');
            const txt = input.value.trim();
            if (!txt) return;

            try {
              const msg = await window.api.sendMessage(activeBooking.id, driverProfile.name, txt);
              appendChatBubbleToDOM(msg);
              input.value = '';
            } catch(e) {
              console.error(e);
            }
          });
        }

        // Advance checklist button click
        container.querySelector('#driver-status-advance-btn')?.addEventListener('click', async () => {
          const nextStates = {
            accepted: 'arrived',
            arrived: 'enroute',
            enroute: 'completed'
          };
          const next = nextStates[activeBooking.status];
          if (!next) return;

          try {
            activeBooking = await window.api.updateBookingStatus(activeBooking.id, next);
            if (next === 'completed') {
              activeBooking = null;
              if (window.simulation && window.simulation.isSimulating) {
                window.simulation.stopDriveSimulation();
              }
            }
            triggerDashboardsReRender();
          } catch(e) {
            console.error(e);
          }
        });

        // GPS Simulator trigger click
        container.querySelector('#driver-gps-sim-btn')?.addEventListener('click', () => {
          const target = (activeBooking.status === 'enroute') 
            ? { lat: activeBooking.pickup_lat, lng: activeBooking.pickup_lng } // Sandbox path target Hospital
            : { lat: activeBooking.pickup_lat, lng: activeBooking.pickup_lng };
          
          // Locate designated hospital if en route
          let dest = { lat: activeBooking.pickup_lat, lng: activeBooking.pickup_lng };
          if (activeBooking.status === 'enroute' && activeBooking.hospital_id) {
            const hosp = hospitalsCached.find(h => h.id === activeBooking.hospital_id);
            if (hosp) dest = { lat: hosp.lat, lng: hosp.lng };
          } else {
            dest = { lat: activeBooking.pickup_lat, lng: activeBooking.pickup_lng };
          }

          const btnText = container.querySelector('#driver-gps-btn-text');
          const btn = container.querySelector('#driver-gps-sim-btn');

          if (window.simulation.isSimulating) {
            window.simulation.stopDriveSimulation();
            if (btnText) btnText.innerText = 'Simulate GPS Drive';
            if (btn) btn.style.background = 'var(--color-medical)';
          } else {
            if (btnText) btnText.innerText = 'Simulating Drive...';
            if (btn) btn.style.background = 'var(--color-warning)';
            
            window.simulation.toggleDriveSimulation(
              activeBooking, 
              driverProfile, 
              dest, 
              (newCoords) => {
                // Update local driving markers
                if (activeBooking) {
                  activeBooking.driver_lat = newCoords.lat;
                  activeBooking.driver_lng = newCoords.lng;
                }
              }, 
              () => {
                if (btnText) btnText.innerText = 'Simulate GPS Drive';
                if (btn) btn.style.background = 'var(--color-medical)';
                alert('Ambulance unit arrived at coordinates destination!');
              }
            );
          }
        });

      }, 100);
    }
  }

  // Flashing dispatcher alert sirens overlay
  function renderDriverDispatchOverlay(booking) {
    // Check if dispatch alarm already rendered to prevent duplicates
    if (document.getElementById('sirens-dispatch-overlay-container')) return;

    // Siren alarm play sound
    window.simulation.startSirenSound();

    const div = document.createElement('div');
    div.id = 'sirens-dispatch-overlay-container';
    div.className = 'dispatch-overlay';
    div.innerHTML = `
      <div class="dispatch-alert-card">
        <div class="dispatch-siren-icon pulsing-alert-ring">
          <i class="fa-solid fa-triangle-exclamation"  style="width: 36px; height: 36px;"></i>
        </div>
        <h2 class="dispatch-alert-title">CRITICAL INCIDENT DISPATCH</h2>
        <div class="dispatch-detail-box">
          <div class="dispatch-detail-row">
            <span class="dispatch-detail-label">Incident Class:</span>
            <span class="dispatch-detail-val" style="color: var(--color-emergency);">${booking.emergency_type}</span>
          </div>
          <div class="dispatch-detail-row">
            <span class="dispatch-detail-label">Priority Code:</span>
            <span class="badge badge-critical">${booking.priority}</span>
          </div>
          <div class="dispatch-detail-row">
            <span class="dispatch-detail-label">Location District:</span>
            <span class="dispatch-detail-val">NYC Trauma Scope</span>
          </div>
        </div>
        <div class="dispatch-btn-row">
          <button class="btn-danger" id="driver-accept-alert-btn">ACCEPT SOS</button>
          <button class="btn-secondary" id="driver-reject-alert-btn">REJECT DECK</button>
        </div>
      </div>
    `;

    document.body.appendChild(div);
    

    // Accept Booking click
    document.getElementById('driver-accept-alert-btn').addEventListener('click', async () => {
      window.simulation.stopSirenSound();
      window.simulation.playAcceptChirp();
      document.body.removeChild(div);
      
      const driverProfile = window.api.getCurrentUser() || { name: 'Marcus Brody', role: 'driver', id: 'usr_driver_1', vehicle_number: 'AMB-NYC-402' };

      try {
        activeBooking = await window.api.acceptBooking(booking.id, driverProfile);
        triggerDashboardsReRender();
      } catch(e) {
        console.error(e);
      }
    });

    // Reject Booking click
    document.getElementById('driver-reject-alert-btn').addEventListener('click', () => {
      window.simulation.stopSirenSound();
      document.body.removeChild(div);
    });
  }

  // ==========================================
  // 3. HOSPITAL BAY RENDER LOGIC
  // ==========================================
  async function renderHospitalView(container) {
    const mapId = isSplitSimMode ? 'sim-hospital-tracker-map' : 'hospital-tracker-map';
    const hospUser = window.api.getCurrentUser() || { name: 'Metro General Staff', role: 'hospital', hospital_id: 'hosp_metro_1' };

    // Ensure we always have a hospital — reload cache if empty
    if (!hospitalsCached || hospitalsCached.length === 0) {
      try { hospitalsCached = await window.api.fetchHospitals(); } catch(e) { console.error(e); }
    }

    // Built-in fallback hospital so the page NEVER shows empty
    const FALLBACK_HOSP = {
      id: 'hosp_metro_1', name: 'Metro General Trauma Center',
      lat: 40.7356, lng: -73.9903, total_beds: 50, available_beds: 12,
      icu_beds_total: 8, icu_beds_available: 3, capacity_status: 'normal',
      operating_hours: '24/7 Emergency Services',
      trauma_rooms: [
        { id: 'T-101', status: 'ready', assignedDoctor: '' },
        { id: 'T-102', status: 'occupied', assignedDoctor: 'Dr. Gregory House' },
        { id: 'T-103', status: 'ready', assignedDoctor: '' },
        { id: 'T-104', status: 'ready', assignedDoctor: '' }
      ]
    };

    let activeHosp = hospitalsCached.find(h => h.id === hospUser.hospital_id) || hospitalsCached[0] || FALLBACK_HOSP;

    let inbound = [], allBookings = [];
    try {
      allBookings = await window.api.fetchBookings();
      
      // Dynamically change the hospital view based on the active booking (useful for simulation mode)
      const anyActiveBooking = allBookings.find(b => ['pending', 'accepted', 'arrived', 'enroute'].includes(b.status) && b.hospital_id);
      if (anyActiveBooking) {
        const foundHosp = hospitalsCached.find(h => h.id === anyActiveBooking.hospital_id);
        if (foundHosp) activeHosp = foundHosp;
      }

      inbound = allBookings.filter(b => b.hospital_id === activeHosp.id && ['pending', 'accepted', 'arrived', 'enroute'].includes(b.status));
    } catch(e) { console.error(e); }

    // Mock staff list (always visible)
    const mockStaff = [
      { staff_name: 'Dr. Meredith Grey', role: 'Surgeon', department: 'Trauma', is_on_duty: true },
      { staff_name: 'Dr. Gregory House', role: 'Diagnostics', department: 'ICU', is_on_duty: true },
      { staff_name: 'Nurse Elena Vasquez', role: 'RN', department: 'Emergency', is_on_duty: true },
      { staff_name: 'Dr. Derek Shepherd', role: 'Neurosurgeon', department: 'Neuro', is_on_duty: false },
      { staff_name: 'Nurse Marcus Webb', role: 'Paramedic', department: 'Triage', is_on_duty: true },
    ];

    // Mock emergency log (always visible)
    const mockLogs = [
      { date: '2025-05-22 08:14', type: 'Cardiac Arrest', status: 'Treated & Discharged', driver: 'Marcus Brody', eta: '6 min' },
      { date: '2025-04-10 14:30', type: 'Road Accident', status: 'Admitted ICU', driver: 'Elena Vasquez', eta: '9 min' },
      { date: '2025-02-01 19:05', type: 'Severe Stroke', status: 'Transferred', driver: 'N/A', eta: 'N/A' },
    ];

    // Select the first inbound ambulance as default telemetry lock
    let selectedInbound = inbound.length > 0 ? inbound[0] : null;

    // Determine ward bed utilization %
    const wardPct = Math.round(((activeHosp.total_beds - activeHosp.available_beds) / activeHosp.total_beds) * 100);
    const icuPct = Math.round(((( activeHosp.icu_beds_total || 8) - (activeHosp.icu_beds_available || 3)) / (activeHosp.icu_beds_total || 8)) * 100);
    const doctorsOnDuty = mockStaff.filter(s => s.is_on_duty && s.role.includes('Dr.') || s.role === 'Surgeon' || s.role === 'Neurosurgeon').length;

    container.innerHTML = `
      <!-- TOP STATS STRIP -->
      <div class="stats-strip" style="margin-bottom: 24px;">
        <div class="glass-panel stat-card">
          <div class="stat-icon-wrapper" style="background: rgba(52,199,89,0.12); color: var(--color-success);">
            <i class="fa-solid fa-hospital"></i>
          </div>
          <div>
            <div class="stat-value" style="font-size: 1rem; color: var(--color-success);">${activeHosp.name}</div>
            <div class="stat-label">${activeHosp.operating_hours || '24/7 Emergency'}</div>
          </div>
        </div>

        <div class="glass-panel stat-card" style="display:flex;justify-content:space-between;align-items:center;">
          <div style="display:flex;align-items:center;gap:14px;">
            <div class="stat-icon-wrapper" style="background: rgba(0,210,255,0.12); color: var(--color-medical);">
              <i class="fa-solid fa-bed-pulse"></i>
            </div>
            <div>
              <div class="stat-value hosp-beds-display">${activeHosp.available_beds} / ${activeHosp.total_beds}</div>
              <div class="stat-label">Ward Beds Available</div>
            </div>
          </div>
          <div style="display:flex;gap:6px;">
            <button class="btn-secondary hosp-beds-inc" style="padding:6px 12px;font-size:0.9rem;">+</button>
            <button class="btn-secondary hosp-beds-dec" style="padding:6px 12px;font-size:0.9rem;">–</button>
          </div>
        </div>

        <div class="glass-panel stat-card" style="display:flex;justify-content:space-between;align-items:center;">
          <div style="display:flex;align-items:center;gap:14px;">
            <div class="stat-icon-wrapper" style="background: rgba(255,149,0,0.12); color: var(--color-warning);">
              <i class="fa-solid fa-heart-pulse"></i>
            </div>
            <div>
              <div class="stat-value hosp-icu-display">${activeHosp.icu_beds_available || 3} / ${activeHosp.icu_beds_total || 8}</div>
              <div class="stat-label">ICU Beds Available</div>
            </div>
          </div>
          <div style="display:flex;gap:6px;">
            <button class="btn-secondary hosp-icu-inc" style="padding:6px 12px;font-size:0.9rem;">+</button>
            <button class="btn-secondary hosp-icu-dec" style="padding:6px 12px;font-size:0.9rem;">–</button>
          </div>
        </div>

        <div class="glass-panel stat-card">
          <div class="stat-icon-wrapper" style="background: rgba(255,59,48,0.12); color: var(--color-emergency);">
            <i class="fa-solid fa-triangle-exclamation"></i>
          </div>
          <div>
            <div class="stat-value">${inbound.length} Active</div>
            <div class="stat-label">Inbound Emergencies</div>
          </div>
        </div>
      </div>

      <!-- TAB NAV -->
      <div class="glass-panel" style="margin-bottom:20px;padding:0;">
        <div style="display:flex;border-bottom:1px solid var(--border-glass);overflow-x:auto;">
          <button class="hosp-tab-btn active" data-tab="tab-emergency-monitor" style="padding:14px 20px;background:none;border:none;color:#fff;font-weight:800;cursor:pointer;border-bottom:2px solid var(--color-emergency);white-space:nowrap;">🚨 Emergency Monitoring</button>
          <button class="hosp-tab-btn" data-tab="tab-capacity" style="padding:14px 20px;background:none;border:none;color:var(--text-secondary);font-weight:800;cursor:pointer;white-space:nowrap;">🛏️ Capacity Management</button>
          <button class="hosp-tab-btn" data-tab="tab-patient-monitor" style="padding:14px 20px;background:none;border:none;color:var(--text-secondary);font-weight:800;cursor:pointer;white-space:nowrap;">💓 Patient Monitoring</button>
          <button class="hosp-tab-btn" data-tab="tab-comms" style="padding:14px 20px;background:none;border:none;color:var(--text-secondary);font-weight:800;cursor:pointer;white-space:nowrap;">💬 Communication</button>
          <button class="hosp-tab-btn" data-tab="tab-logs" style="padding:14px 20px;background:none;border:none;color:var(--text-secondary);font-weight:800;cursor:pointer;white-space:nowrap;">📋 Logs & Statistics</button>
        </div>
      </div>

      <!-- ============================= -->
      <!-- TAB 1: EMERGENCY MONITORING   -->
      <!-- ============================= -->
      <div class="hosp-tab-content tab-emergency-monitor">
        <div class="dashboard-grid">
          <!-- SIDEBAR: Incoming Alerts -->
          <div class="dashboard-sidebar">
            <div class="glass-panel" style="padding:20px;">
              <h3 style="font-size:1rem;font-weight:800;margin-bottom:14px;display:flex;align-items:center;gap:8px;color:var(--color-emergency);">
                <i class="fa-solid fa-bell"></i> Incoming Alerts
              </h3>
              <div id="${mapId}-inbound-list" style="display:flex;flex-direction:column;gap:10px;max-height:420px;overflow-y:auto;">
                ${inbound.length === 0 ? `
                  <div style="text-align:center;padding:24px 0;color:var(--text-secondary);font-size:0.82rem;">
                    <i class="fa-solid fa-circle-check" style="color:var(--color-success);font-size:1.5rem;margin-bottom:8px;display:block;"></i>
                    No active inbound ambulances.<br>System standing by.
                  </div>
                ` : inbound.map((b, idx) => `
                  <div class="emergency-item ${idx === 0 ? 'emergency-item-active' : ''}" data-booking-id="${b.id}" style="cursor:pointer;">
                    <div style="flex:1;">
                      <div class="emergency-item-title">${b.emergency_type || 'Emergency'}</div>
                      <div class="emergency-item-meta">
                        <span>Patient: ${b.patient_name || 'Unknown'}</span>
                        <span>ETA: <strong style="color:var(--color-medical);">${b.eta || '?'} min</strong></span>
                        <span>Unit: ${b.driver_vehicle || 'AMB'}</span>
                      </div>
                    </div>
                    <span class="badge ${b.status === 'enroute' ? 'badge-critical' : 'badge-success'}">${b.status}</span>
                  </div>
                `).join('')}
              </div>

              <!-- Ambulance ETA Panel -->
              ${selectedInbound ? `
                <div style="margin-top:16px;padding:14px;background:rgba(0,210,255,0.07);border:1px solid rgba(0,210,255,0.2);border-radius:10px;">
                  <div style="font-size:0.72rem;color:var(--text-secondary);font-weight:700;margin-bottom:8px;">AMBULANCE ETA</div>
                  <div style="display:flex;justify-content:space-between;font-size:0.82rem;margin-bottom:6px;">
                    <span>Unit:</span><strong>${selectedInbound.driver_vehicle || 'AMB-NYC-402'}</strong>
                  </div>
                  <div style="display:flex;justify-content:space-between;font-size:0.82rem;margin-bottom:6px;">
                    <span>Driver:</span><strong>${selectedInbound.driver_name || 'On Route'}</strong>
                  </div>
                  <div style="display:flex;justify-content:space-between;font-size:0.82rem;">
                    <span>Estimated Arrival:</span><strong style="color:var(--color-medical);">${selectedInbound.eta || '~8'} min</strong>
                  </div>
                </div>
              ` : ''}
            </div>
          </div>

          <!-- MAIN: Live Map -->
          <div class="dashboard-main">
            ${selectedInbound ? `
              <div class="map-container-wrapper" id="${mapId}" style="min-height:350px;"></div>
              <div style="margin-top:12px;padding:12px 16px;background:rgba(52,199,89,0.07);border:1px solid rgba(52,199,89,0.2);border-radius:10px;display:flex;align-items:center;gap:12px;">
                <i class="fa-solid fa-location-dot" style="color:var(--color-success);font-size:1.2rem;"></i>
                <div>
                  <div style="font-weight:700;font-size:0.88rem;">Arrival Tracking Active</div>
                  <div style="font-size:0.76rem;color:var(--text-secondary);">Ambulance GPS signal locked — monitoring route to facility.</div>
                </div>
              </div>
            ` : `
              <div class="glass-panel" style="min-height:400px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px;color:var(--text-secondary);">
                <i class="fa-solid fa-satellite-dish" style="font-size:3rem;color:var(--color-medical);opacity:0.4;"></i>
                <div style="text-align:center;">
                  <div style="font-size:1rem;font-weight:700;margin-bottom:4px;">Awaiting Emergency Signal</div>
                  <div style="font-size:0.8rem;">Live map will appear when an ambulance is dispatched to this facility.</div>
                </div>
              </div>
            `}
          </div>
        </div>
      </div>

      <!-- ============================= -->
      <!-- TAB 2: CAPACITY MANAGEMENT    -->
      <!-- ============================= -->
      <div class="hosp-tab-content tab-capacity" style="display:none;">
        <div class="dashboard-grid">
          <div class="dashboard-sidebar">
            <!-- Doctor Availability -->
            <div class="glass-panel" style="padding:20px;">
              <h3 style="font-size:1rem;font-weight:800;margin-bottom:14px;display:flex;align-items:center;gap:8px;">
                <i class="fa-solid fa-user-doctor" style="color:var(--color-medical);"></i> Doctor Availability
              </h3>
              <div style="display:flex;flex-direction:column;gap:10px;max-height:460px;overflow-y:auto;">
                ${mockStaff.map(s => `
                  <div style="padding:10px 14px;border-radius:8px;background:rgba(255,255,255,0.03);border:1px solid var(--border-glass);display:flex;justify-content:space-between;align-items:center;">
                    <div>
                      <div style="font-weight:700;font-size:0.88rem;">${s.staff_name}</div>
                      <div style="font-size:0.72rem;color:var(--text-secondary);">${s.role} · ${s.department}</div>
                    </div>
                    <span class="badge ${s.is_on_duty ? 'badge-success' : 'badge-muted'}">${s.is_on_duty ? 'On Duty' : 'Off Duty'}</span>
                  </div>
                `).join('')}
              </div>
            </div>
          </div>

          <div class="dashboard-main">
            <!-- ICU & Ward Bed Utilization -->
            <div class="glass-panel" style="padding:24px;margin-bottom:20px;">
              <h3 style="font-size:1.1rem;font-weight:800;margin-bottom:20px;display:flex;align-items:center;gap:8px;">
                <i class="fa-solid fa-bed-pulse" style="color:var(--color-medical);"></i> ICU & Bed Availability
              </h3>
              <div style="display:grid;grid-template-columns:1fr 1fr;gap:20px;margin-bottom:24px;">
                <!-- Ward Beds -->
                <div style="padding:20px;border-radius:12px;border:1px solid var(--border-glass);background:rgba(0,210,255,0.04);">
                  <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
                    <div style="font-size:0.82rem;color:var(--text-secondary);font-weight:700;">WARD BEDS</div>
                    <div style="display:flex;gap:6px;">
                      <button class="btn-secondary hosp-beds-inc" style="padding:4px 10px;font-size:0.8rem;">+</button>
                      <button class="btn-secondary hosp-beds-dec" style="padding:4px 10px;font-size:0.8rem;">–</button>
                    </div>
                  </div>
                  <div class="stat-value hosp-beds-display" style="font-size:2rem;margin-bottom:6px;">${activeHosp.available_beds}<span style="font-size:1rem;color:var(--text-secondary);">/${activeHosp.total_beds}</span></div>
                  <div style="font-size:0.75rem;color:var(--text-secondary);margin-bottom:10px;">Available</div>
                  <div style="height:8px;background:var(--bg-tertiary);border-radius:8px;overflow:hidden;">
                    <div style="height:100%;width:${wardPct}%;background:${wardPct > 80 ? 'var(--color-emergency)' : 'var(--color-success)'};border-radius:8px;transition:width 0.5s;"></div>
                  </div>
                  <div style="font-size:0.72rem;color:var(--text-secondary);margin-top:6px;">${wardPct}% Occupancy</div>
                </div>

                <!-- ICU Beds -->
                <div style="padding:20px;border-radius:12px;border:1px solid var(--border-glass);background:rgba(255,149,0,0.04);">
                  <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
                    <div style="font-size:0.82rem;color:var(--text-secondary);font-weight:700;">ICU BEDS</div>
                    <div style="display:flex;gap:6px;">
                      <button class="btn-secondary hosp-icu-inc" style="padding:4px 10px;font-size:0.8rem;">+</button>
                      <button class="btn-secondary hosp-icu-dec" style="padding:4px 10px;font-size:0.8rem;">–</button>
                    </div>
                  </div>
                  <div class="stat-value hosp-icu-display" style="font-size:2rem;margin-bottom:6px;">${activeHosp.icu_beds_available || 3}<span style="font-size:1rem;color:var(--text-secondary);">/${activeHosp.icu_beds_total || 8}</span></div>
                  <div style="font-size:0.75rem;color:var(--text-secondary);margin-bottom:10px;">Available</div>
                  <div style="height:8px;background:var(--bg-tertiary);border-radius:8px;overflow:hidden;">
                    <div style="height:100%;width:${icuPct}%;background:${icuPct > 75 ? 'var(--color-emergency)' : 'var(--color-warning)'};border-radius:8px;transition:width 0.5s;"></div>
                  </div>
                  <div style="font-size:0.72rem;color:var(--text-secondary);margin-top:6px;">${icuPct}% Occupancy</div>
                </div>
              </div>

              <!-- Capacity Status Toggle -->
              <div style="padding:16px;border-radius:10px;background:rgba(255,255,255,0.03);border:1px solid var(--border-glass);">
                <div style="font-size:0.82rem;font-weight:700;margin-bottom:10px;">Overall Facility Capacity Status</div>
                <div style="display:flex;gap:10px;flex-wrap:wrap;">
                  <button class="btn-primary hosp-cap-btn ${!activeHosp.capacity_status || activeHosp.capacity_status === 'normal' ? '' : 'btn-secondary'}" data-cap="normal" style="flex:1;padding:10px;font-size:0.8rem;">🟢 Normal</button>
                  <button class="btn-primary hosp-cap-btn ${activeHosp.capacity_status === 'busy' ? '' : 'btn-secondary'}" data-cap="busy" style="flex:1;padding:10px;font-size:0.8rem;background:${activeHosp.capacity_status === 'busy' ? 'var(--color-warning)' : ''};">🟡 Busy</button>
                  <button class="btn-primary hosp-cap-btn ${activeHosp.capacity_status === 'full' ? '' : 'btn-secondary'}" data-cap="full" style="flex:1;padding:10px;font-size:0.8rem;background:${activeHosp.capacity_status === 'full' ? 'var(--color-emergency)' : ''};">🔴 Full / Divert</button>
                </div>
              </div>
            </div>

            <!-- Trauma Bay Board -->
            <div class="glass-panel" style="padding:24px;">
              <h3 style="font-size:1.1rem;font-weight:800;margin-bottom:20px;display:flex;align-items:center;gap:8px;">
                <i class="fa-solid fa-door-open" style="color:var(--color-emergency);"></i> Trauma Bay Operations Board
              </h3>
              <div class="hospital-bay-card">
                ${(activeHosp.trauma_rooms || []).map(room => {
                  const isOccupied = room.status === 'occupied';
                  return `
                    <div class="trauma-room-cell ${isOccupied ? 'trauma-room-cell-occupied' : 'trauma-room-cell-ready'}" data-room-id="${room.id}">
                      <div class="trauma-room-header">
                        <span class="trauma-room-title">${room.id}</span>
                        <span class="badge ${isOccupied ? 'badge-critical' : 'badge-success'}">${isOccupied ? 'Occupied' : 'Ready'}</span>
                      </div>
                      <div class="doctor-assignment-row">
                        <span class="doctor-assignment-label">Lead Surgeon</span>
                        <span class="doctor-assignment-name">${room.assignedDoctor || '— Standing By'}</span>
                      </div>
                      <button class="btn ${isOccupied ? 'btn-secondary' : 'btn-danger'} allocate-room-btn" style="padding:8px;font-size:0.78rem;width:100%;margin-top:8px;" data-room-id="${room.id}" data-status="${room.status}">
                        <i class="fa-solid ${isOccupied ? 'fa-door-open' : 'fa-user-doctor'}"></i>
                        ${isOccupied ? 'Vacate Bay' : 'Assign Surgeon'}
                      </button>
                    </div>
                  `;
                }).join('')}
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- ============================= -->
      <!-- TAB 3: PATIENT MONITORING     -->
      <!-- ============================= -->
      <div class="hosp-tab-content tab-patient-monitor" style="display:none;">
        <div class="dashboard-grid">
          <div class="dashboard-sidebar">
            <div class="glass-panel" style="padding:20px;">
              <h3 style="font-size:1rem;font-weight:800;margin-bottom:14px;display:flex;align-items:center;gap:8px;color:var(--color-medical);">
                <i class="fa-solid fa-person-walking-arrow-right"></i> Arrival Tracking
              </h3>
              ${inbound.length === 0 ? `
                <div style="text-align:center;padding:24px 0;color:var(--text-secondary);font-size:0.82rem;">
                  No patients in transit to this facility.
                </div>
              ` : inbound.map((b, idx) => `
                <div class="emergency-item ${idx === 0 ? 'emergency-item-active' : ''} hosp-patient-selector" data-booking-id="${b.id}" style="cursor:pointer;margin-bottom:10px;">
                  <div style="flex:1;">
                    <div class="emergency-item-title">${b.patient_name || 'Patient'}</div>
                    <div class="emergency-item-meta">
                      <span>Condition: ${b.emergency_type}</span>
                      <span>ETA: ${b.eta || '?'} min</span>
                    </div>
                  </div>
                  <span class="badge badge-critical">${b.status}</span>
                </div>
              `).join('')}
            </div>
          </div>

          <div class="dashboard-main">
            <!-- Vitals Panel -->
            <div class="glass-panel" style="padding:24px;margin-bottom:16px;background:rgba(0,210,255,0.04);border-color:rgba(0,210,255,0.2);">
              <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px;">
                <h3 style="font-size:1.1rem;font-weight:800;color:var(--color-medical);">
                  <i class="fa-solid fa-heart-pulse"></i> Live Patient Vitals
                </h3>
                <div style="display:flex;align-items:center;gap:8px;">
                  <span id="${mapId}-telemetry-patient-name" style="font-size:0.82rem;color:var(--text-secondary);">${selectedInbound ? selectedInbound.patient_name || 'Patient' : 'Awaiting signal...'}</span>
                  <span class="badge ${selectedInbound ? 'badge-success' : 'badge-muted'}">${selectedInbound ? 'STREAMING' : 'OFFLINE'}</span>
                </div>
              </div>

              <!-- ECG Wave -->
              <div style="height:80px;width:100%;margin-bottom:20px;">
                <svg id="${mapId}-ecg-wave" style="width:100%;height:100%;background:rgba(0,0,0,0.4);border-radius:8px;border:1px solid rgba(52,199,89,0.3);"></svg>
              </div>

              <!-- Vital Signs Grid -->
              <div style="display:grid;grid-template-columns:1fr 1fr 1fr 1fr;gap:12px;">
                <div style="text-align:center;padding:16px 8px;background:rgba(255,59,48,0.08);border-radius:10px;border:1px solid rgba(255,59,48,0.2);">
                  <div style="font-size:0.58rem;letter-spacing:1px;color:var(--text-secondary);font-weight:800;margin-bottom:4px;">HEART RATE</div>
                  <div id="${mapId}-vital-bpm" style="font-size:1.6rem;font-weight:900;color:var(--color-emergency);">${selectedInbound?.vitals?.heartRate || '—'}</div>
                  <div style="font-size:0.65rem;color:var(--text-secondary);">BPM</div>
                </div>
                <div style="text-align:center;padding:16px 8px;background:rgba(0,210,255,0.08);border-radius:10px;border:1px solid rgba(0,210,255,0.2);">
                  <div style="font-size:0.58rem;letter-spacing:1px;color:var(--text-secondary);font-weight:800;margin-bottom:4px;">OXYGEN</div>
                  <div id="${mapId}-vital-spo2" style="font-size:1.6rem;font-weight:900;color:var(--color-medical);">${selectedInbound?.vitals?.oxygenLevel || '—'}</div>
                  <div style="font-size:0.65rem;color:var(--text-secondary);">SpO2%</div>
                </div>
                <div style="text-align:center;padding:16px 8px;background:rgba(255,255,255,0.04);border-radius:10px;border:1px solid var(--border-glass);">
                  <div style="font-size:0.58rem;letter-spacing:1px;color:var(--text-secondary);font-weight:800;margin-bottom:4px;">BLOOD PRESS.</div>
                  <div id="${mapId}-vital-bp" style="font-size:1.3rem;font-weight:900;color:#fff;">${selectedInbound?.vitals?.bloodPressure || '—'}</div>
                  <div style="font-size:0.65rem;color:var(--text-secondary);">mmHg</div>
                </div>
                <div style="text-align:center;padding:16px 8px;background:rgba(255,149,0,0.08);border-radius:10px;border:1px solid rgba(255,149,0,0.2);">
                  <div style="font-size:0.58rem;letter-spacing:1px;color:var(--text-secondary);font-weight:800;margin-bottom:4px;">TEMPERATURE</div>
                  <div id="${mapId}-vital-temp" style="font-size:1.6rem;font-weight:900;color:var(--color-warning);">${selectedInbound?.vitals?.temperature || '—'}</div>
                  <div style="font-size:0.65rem;color:var(--text-secondary);">°F</div>
                </div>
              </div>
            </div>

            ${!selectedInbound ? `
              <div style="text-align:center;padding:20px;color:var(--text-secondary);font-size:0.85rem;border:1px dashed var(--border-glass);border-radius:10px;">
                <i class="fa-solid fa-heart-crack" style="font-size:2rem;margin-bottom:12px;display:block;opacity:0.3;"></i>
                No patient telemetry streaming. Trigger an SOS from the Patient dashboard to see live vitals.
              </div>
            ` : ''}
          </div>
        </div>
      </div>

      <!-- ============================= -->
      <!-- TAB 4: COMMUNICATION          -->
      <!-- ============================= -->
      <div class="hosp-tab-content tab-comms" style="display:none;">
        <div class="dashboard-grid">
          <div class="dashboard-sidebar">
            <div class="glass-panel" style="padding:20px;">
              <h3 style="font-size:1rem;font-weight:800;margin-bottom:14px;">Active Channels</h3>
              ${inbound.length === 0 ? `
                <div style="text-align:center;color:var(--text-secondary);font-size:0.8rem;padding:20px 0;">
                  No active emergency channels.
                </div>
              ` : inbound.map(b => `
                <div class="emergency-item emergency-item-active hosp-chat-selector" data-booking-id="${b.id}" style="cursor:pointer;margin-bottom:10px;">
                  <div style="flex:1;">
                    <div class="emergency-item-title">Dispatch #${b.id.slice(0,8)}</div>
                    <div class="emergency-item-meta"><span>${b.patient_name || 'Patient'}</span><span>${b.emergency_type}</span></div>
                  </div>
                  <i class="fa-solid fa-message" style="color:var(--color-medical);"></i>
                </div>
              `).join('')}
              <div style="margin-top:16px;padding:12px;background:rgba(0,210,255,0.07);border-radius:8px;font-size:0.78rem;color:var(--text-secondary);">
                <i class="fa-solid fa-lock" style="color:var(--color-medical);margin-right:6px;"></i>
                All channels are encrypted end-to-end.
              </div>
            </div>
          </div>

          <div class="dashboard-main">
            <div class="glass-panel" style="padding:24px;display:flex;flex-direction:column;height:520px;">
              <h3 style="font-size:1.1rem;font-weight:800;margin-bottom:16px;display:flex;align-items:center;gap:8px;">
                <i class="fa-solid fa-walkie-talkie" style="color:var(--color-medical);"></i>
                Hospital ↔ Ambulance Crew Comms
              </h3>
              <div id="${mapId}-hospital-chat-box" style="flex:1;overflow-y:auto;background:rgba(0,0,0,0.25);border-radius:10px;padding:16px;margin-bottom:14px;display:flex;flex-direction:column;gap:8px;">
                ${selectedInbound ? `
                  <div style="text-align:center;color:var(--text-secondary);font-size:0.75rem;padding:8px;border-bottom:1px solid var(--border-glass);margin-bottom:8px;">
                    Secure channel opened · Dispatch #${selectedInbound.id.slice(0,8)}
                  </div>
                  ${chatMessagesLog.map(m => `
                    <div style="padding:8px 12px;background:rgba(0,210,255,0.08);border-left:3px solid var(--color-medical);border-radius:6px;">
                      <div style="font-size:0.68rem;color:var(--text-secondary);margin-bottom:2px;">${m.sender} · ${new Date(m.timestamp).toLocaleTimeString()}</div>
                      <div style="font-size:0.82rem;">${m.text}</div>
                    </div>
                  `).join('')}
                ` : `
                  <div style="text-align:center;margin:auto;color:var(--text-secondary);">
                    <i class="fa-solid fa-satellite-dish" style="font-size:2rem;margin-bottom:12px;display:block;opacity:0.3;"></i>
                    No active emergency. Chat opens automatically when an ambulance is dispatched.
                  </div>
                `}
              </div>
              <div style="display:flex;gap:10px;">
                <input type="text" class="input-field" id="${mapId}-hospital-chat-input" placeholder="${selectedInbound ? 'Send instructions to ambulance crew...' : 'Awaiting dispatch...'}" ${selectedInbound ? '' : 'disabled'} style="flex:1;">
                <button class="btn-primary" id="${mapId}-hospital-chat-send" ${selectedInbound ? '' : 'disabled'} style="padding:10px 20px;">
                  <i class="fa-solid fa-paper-plane"></i>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- ============================= -->
      <!-- TAB 5: LOGS & STATISTICS      -->
      <!-- ============================= -->
      <div class="hosp-tab-content tab-logs" style="display:none;">
        <div class="dashboard-grid">
          <div class="dashboard-sidebar">
            <div class="glass-panel" style="padding:20px;">
              <h3 style="font-size:1rem;font-weight:800;margin-bottom:14px;">Emergency Records</h3>
              <div style="display:flex;flex-direction:column;gap:10px;max-height:460px;overflow-y:auto;">
                ${mockLogs.map(log => `
                  <div style="padding:12px;border-radius:8px;border:1px solid var(--border-glass);background:rgba(255,255,255,0.02);border-left:3px solid ${log.status.includes('ICU') ? 'var(--color-emergency)' : 'var(--color-success)'};">
                    <div style="font-weight:700;font-size:0.88rem;">${log.type}</div>
                    <div style="font-size:0.72rem;color:var(--text-secondary);margin:4px 0;">${log.date}</div>
                    <div style="font-size:0.75rem;">Outcome: <span style="font-weight:700;">${log.status}</span></div>
                    <div style="font-size:0.72rem;color:var(--text-secondary);">Driver: ${log.driver} · ETA: ${log.eta}</div>
                  </div>
                `).join('')}
                ${allBookings.filter(b => b.status === 'completed' || b.status === 'cancelled').slice(0,5).map(b => `
                  <div style="padding:12px;border-radius:8px;border:1px solid var(--border-glass);background:rgba(255,255,255,0.02);border-left:3px solid ${b.status === 'completed' ? 'var(--color-success)' : 'rgba(255,255,255,0.2)'};">
                    <div style="font-weight:700;font-size:0.88rem;">${b.emergency_type || 'Emergency'}</div>
                    <div style="font-size:0.72rem;color:var(--text-secondary);">Patient: ${b.patient_name || 'Unknown'}</div>
                    <span class="badge ${b.status === 'completed' ? 'badge-success' : 'badge-muted'}" style="margin-top:4px;display:inline-block;">${b.status}</span>
                  </div>
                `).join('')}
              </div>
            </div>
          </div>

          <div class="dashboard-main">
            <div class="glass-panel" style="padding:24px;margin-bottom:20px;">
              <h3 style="font-size:1.1rem;font-weight:800;margin-bottom:20px;">Statistics Overview</h3>

              <!-- Summary Metric Tiles -->
              <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:16px;margin-bottom:24px;">
                <div style="text-align:center;padding:20px;border-radius:12px;background:rgba(52,199,89,0.07);border:1px solid rgba(52,199,89,0.2);">
                  <div style="font-size:2rem;font-weight:900;color:var(--color-success);">${allBookings.filter(b=>b.status==='completed').length + 3}</div>
                  <div style="font-size:0.75rem;color:var(--text-secondary);margin-top:4px;">Total Treated</div>
                </div>
                <div style="text-align:center;padding:20px;border-radius:12px;background:rgba(0,210,255,0.07);border:1px solid rgba(0,210,255,0.2);">
                  <div style="font-size:2rem;font-weight:900;color:var(--color-medical);">8.4</div>
                  <div style="font-size:0.75rem;color:var(--text-secondary);margin-top:4px;">Avg ETA (min)</div>
                </div>
                <div style="text-align:center;padding:20px;border-radius:12px;background:rgba(255,149,0,0.07);border:1px solid rgba(255,149,0,0.2);">
                  <div style="font-size:2rem;font-weight:900;color:var(--color-warning);">${mockStaff.filter(s=>s.is_on_duty).length}</div>
                  <div style="font-size:0.75rem;color:var(--text-secondary);margin-top:4px;">Staff On Duty</div>
                </div>
              </div>

              <!-- Bar Chart: Daily Emergencies -->
              <h4 style="font-size:0.85rem;font-weight:700;color:var(--text-secondary);margin-bottom:14px;">Emergencies Handled (Last 7 Days)</h4>
              <div style="height:130px;display:flex;align-items:flex-end;justify-content:space-between;gap:6px;padding:0 4px;">
                ${[4, 7, 5, 12, 6, 8, inbound.length || 1].map((val, idx) => {
                  const pct = Math.min((val / 15) * 100, 100);
                  const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Today'];
                  const isToday = idx === 6;
                  return `
                    <div style="display:flex;flex-direction:column;align-items:center;flex:1;gap:6px;">
                      <div style="font-size:0.7rem;font-weight:800;">${val}</div>
                      <div style="width:100%;max-width:28px;height:${Math.max(pct, 8)}px;background:${isToday ? 'linear-gradient(to top, var(--color-emergency), var(--color-warning))' : 'linear-gradient(to top, var(--color-medical), #00d2ff)'};border-radius:4px 4px 0 0;box-shadow:${isToday ? '0 0 12px rgba(255,59,48,0.3)' : '0 0 6px rgba(0,210,255,0.2)'};"></div>
                      <div style="font-size:0.66rem;color:var(--text-muted);font-weight:600;">${days[idx]}</div>
                    </div>
                  `;
                }).join('')}
              </div>

              <!-- ETA Response Time Chart -->
              <h4 style="font-size:0.85rem;font-weight:700;color:var(--text-secondary);margin:20px 0 14px;">Avg Ambulance Response Time (mins)</h4>
              <div style="height:100px;display:flex;align-items:flex-end;justify-content:space-between;gap:6px;padding:0 4px;">
                ${[12.5, 9.2, 8.4, 11.1, 7.8, 6.5, 8.0].map((val, idx) => {
                  const pct = Math.min((val / 15) * 100, 100);
                  const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Today'];
                  return `
                    <div style="display:flex;flex-direction:column;align-items:center;flex:1;gap:6px;">
                      <div style="font-size:0.7rem;font-weight:800;">${val}</div>
                      <div style="width:100%;max-width:28px;height:${Math.max(pct, 8)}px;background:linear-gradient(to top, var(--color-warning), var(--color-emergency));border-radius:4px 4px 0 0;"></div>
                      <div style="font-size:0.66rem;color:var(--text-muted);font-weight:600;">${days[idx]}</div>
                    </div>
                  `;
                }).join('')}
              </div>
            </div>
          </div>
        </div>
      </div>
    `;

    // ── Initialize Map ──
    if (selectedInbound) {
      setTimeout(() => {
        const mapDiv = document.getElementById(mapId);
        if (mapDiv) {
          window.maps.initMap(mapDiv, mapId);
          window.maps.updateTracker(mapId,
            { lat: selectedInbound.pickup_lat, lng: selectedInbound.pickup_lng },
            selectedInbound,
            { lat: selectedInbound.driver_lat, lng: selectedInbound.driver_lng },
            selectedInbound.status, hospitalsCached
          );
        }
      }, 100);
      setTimeout(() => {
        window.telemetry.startECG(`${mapId}-ecg-wave`, selectedInbound.vitals?.heartRate || 82);
      }, 200);
    }

    // ── Bind All Event Listeners ──
    setTimeout(() => {

      // Tab switching
      container.querySelectorAll('.hosp-tab-btn').forEach(btn => {
        btn.addEventListener('click', () => {
          container.querySelectorAll('.hosp-tab-btn').forEach(b => {
            b.style.color = 'var(--text-secondary)';
            b.style.borderBottom = 'none';
          });
          container.querySelectorAll('.hosp-tab-content').forEach(c => c.style.display = 'none');
          btn.style.color = '#fff';
          btn.style.borderBottom = '2px solid var(--color-emergency)';
          container.querySelectorAll('.' + btn.getAttribute('data-tab')).forEach(c => c.style.display = 'block');
        });
      });

      // Ward beds +/– (all instances via class)
      let localBeds = activeHosp.available_beds;
      container.querySelectorAll('.hosp-beds-inc').forEach(b => b.addEventListener('click', async () => {
        try {
          const updated = await window.api.updateHospitalBeds(activeHosp.id, ++localBeds);
          if (updated) { localBeds = updated.available_beds; hospitalsCached = hospitalsCached.map(h => h.id === updated.id ? updated : h); }
          container.querySelectorAll('.hosp-beds-display').forEach(el => el.innerHTML = `${localBeds}<span style="font-size:1rem;color:var(--text-secondary);">/${activeHosp.total_beds}</span>`);
          window.showToast('Beds Updated', `Ward beds: ${localBeds}/${activeHosp.total_beds}`, 'success');
        } catch(e) { console.error(e); }
      }));
      container.querySelectorAll('.hosp-beds-dec').forEach(b => b.addEventListener('click', async () => {
        if (localBeds <= 0) return;
        try {
          const updated = await window.api.updateHospitalBeds(activeHosp.id, --localBeds);
          if (updated) { localBeds = updated.available_beds; hospitalsCached = hospitalsCached.map(h => h.id === updated.id ? updated : h); }
          container.querySelectorAll('.hosp-beds-display').forEach(el => el.innerHTML = `${localBeds}<span style="font-size:1rem;color:var(--text-secondary);">/${activeHosp.total_beds}</span>`);
          window.showToast('Beds Updated', `Ward beds: ${localBeds}/${activeHosp.total_beds}`, 'info');
        } catch(e) { console.error(e); }
      }));

      // ICU beds +/–
      let localIcu = activeHosp.icu_beds_available || 3;
      const icuTotal = activeHosp.icu_beds_total || 8;
      container.querySelectorAll('.hosp-icu-inc').forEach(b => b.addEventListener('click', () => {
        if (localIcu >= icuTotal) return;
        localIcu++;
        container.querySelectorAll('.hosp-icu-display').forEach(el => el.innerHTML = `${localIcu}<span style="font-size:1rem;color:var(--text-secondary);">/${icuTotal}</span>`);
        window.showToast('ICU Updated', `ICU beds: ${localIcu}/${icuTotal}`, 'success');
      }));
      container.querySelectorAll('.hosp-icu-dec').forEach(b => b.addEventListener('click', () => {
        if (localIcu <= 0) return;
        localIcu--;
        container.querySelectorAll('.hosp-icu-display').forEach(el => el.innerHTML = `${localIcu}<span style="font-size:1rem;color:var(--text-secondary);">/${icuTotal}</span>`);
        window.showToast('ICU Updated', `ICU beds: ${localIcu}/${icuTotal}`, 'info');
      }));

      // Capacity status buttons
      container.querySelectorAll('.hosp-cap-btn').forEach(btn => {
        btn.addEventListener('click', async () => {
          const cap = btn.getAttribute('data-cap');
          try {
            await window.api.updateHospitalBeds(activeHosp.id, localBeds, localIcu, cap);
            window.showToast('Status Updated', `Facility status set to ${cap.toUpperCase()}`, 'success');
          } catch(e) { console.error(e); }
        });
      });

      // Trauma Bay allocation
      container.querySelectorAll('.allocate-room-btn').forEach(btn => {
        btn.addEventListener('click', async () => {
          const roomId = btn.getAttribute('data-room-id');
          const currentStatus = btn.getAttribute('data-status');
          const nextStatus = currentStatus === 'ready' ? 'occupied' : 'ready';
          let nextDoctor = '';
          if (nextStatus === 'occupied') {
            const name = prompt('Assign Lead Surgeon (e.g. Dr. Meredith Grey):');
            if (name === null) return;
            nextDoctor = name.trim() || 'On-Call Surgeon';
          }
          try {
            const updated = await window.api.updateTraumaRoom(activeHosp.id, roomId, nextStatus, nextDoctor);
            hospitalsCached = hospitalsCached.map(h => h.id === updated.id ? updated : h);
            triggerDashboardsReRender();
            window.showToast('Bay Updated', nextStatus === 'occupied' ? `Assigned to ${nextDoctor}` : 'Bay vacated.', 'success');
          } catch(e) { console.error(e); }
        });
      });

      // Inbound list click → update map + vitals
      container.querySelectorAll(`#${mapId}-inbound-list .emergency-item`).forEach(item => {
        item.addEventListener('click', async () => {
          container.querySelectorAll(`#${mapId}-inbound-list .emergency-item`).forEach(i => i.classList.remove('emergency-item-active'));
          item.classList.add('emergency-item-active');
          const bid = item.getAttribute('data-booking-id');
          const bookings = await window.api.fetchBookings();
          const found = bookings.find(b => b.id === bid);
          if (found) {
            selectedInbound = found;
            const bpmEl = container.querySelector(`#${mapId}-vital-bpm`);
            const spo2El = container.querySelector(`#${mapId}-vital-spo2`);
            const bpEl = container.querySelector(`#${mapId}-vital-bp`);
            const tempEl = container.querySelector(`#${mapId}-vital-temp`);
            if (bpmEl) bpmEl.innerText = found.vitals?.heartRate || '—';
            if (spo2El) spo2El.innerText = found.vitals?.oxygenLevel || '—';
            if (bpEl) bpEl.innerText = found.vitals?.bloodPressure || '—';
            if (tempEl) tempEl.innerText = found.vitals?.temperature || '—';
            window.telemetry.startECG(`${mapId}-ecg-wave`, found.vitals?.heartRate || 82);
            window.maps.updateTracker(mapId,
              { lat: found.pickup_lat, lng: found.pickup_lng }, found,
              { lat: found.driver_lat, lng: found.driver_lng },
              found.status, hospitalsCached
            );
          }
        });
      });

      // Patient selector in Patient Monitoring tab
      container.querySelectorAll('.hosp-patient-selector').forEach(item => {
        item.addEventListener('click', async () => {
          const bid = item.getAttribute('data-booking-id');
          const bookings = await window.api.fetchBookings();
          const found = bookings.find(b => b.id === bid);
          if (found) {
            const nameEl = container.querySelector(`#${mapId}-telemetry-patient-name`);
            if (nameEl) nameEl.innerText = found.patient_name || 'Patient';
            const bpmEl = container.querySelector(`#${mapId}-vital-bpm`);
            const spo2El = container.querySelector(`#${mapId}-vital-spo2`);
            const bpEl = container.querySelector(`#${mapId}-vital-bp`);
            const tempEl = container.querySelector(`#${mapId}-vital-temp`);
            if (bpmEl) bpmEl.innerText = found.vitals?.heartRate || '—';
            if (spo2El) spo2El.innerText = found.vitals?.oxygenLevel || '—';
            if (bpEl) bpEl.innerText = found.vitals?.bloodPressure || '—';
            if (tempEl) tempEl.innerText = found.vitals?.temperature || '—';
            window.telemetry.startECG(`${mapId}-ecg-wave`, found.vitals?.heartRate || 82);
          }
        });
      });

      // Chat send
      const chatSendBtn = container.querySelector(`#${mapId}-hospital-chat-send`);
      if (chatSendBtn && selectedInbound) {
        chatSendBtn.addEventListener('click', () => {
          const input = container.querySelector(`#${mapId}-hospital-chat-input`);
          const msg = input?.value?.trim();
          if (!msg) return;
          const chatBox = container.querySelector(`#${mapId}-hospital-chat-box`);
          chatBox.innerHTML += `<div style="padding:8px 12px;background:rgba(0,210,255,0.1);border-left:3px solid var(--color-medical);border-radius:6px;"><div style="font-size:0.68rem;color:var(--text-secondary);margin-bottom:2px;">Hospital Staff · ${new Date().toLocaleTimeString()}</div><div style="font-size:0.82rem;">${msg}</div></div>`;
          chatBox.scrollTop = chatBox.scrollHeight;
          if (input) input.value = '';
          chatMessagesLog.push({ id: Date.now().toString(), sender: 'Hospital Staff', text: msg, timestamp: new Date().toISOString() });
        });
      }

    }, 100);
  }
  // ==========================================
  // 4. ADMIN CONTROL ROOM RENDER LOGIC
  // ==========================================
  async function renderAdminView(container) {
    const mapId = 'admin-tracker-map';
    
    let incidents = [], usersList = [], driversList = [];
    try {
      incidents = await window.api.fetchBookings();
      usersList = await window.api.fetchAllUsers();
      driversList = await window.api.fetchAllDrivers();
      if (!hospitalsCached || hospitalsCached.length === 0) {
        hospitalsCached = await window.api.fetchHospitals();
      }
    } catch(e) {
      console.error(e);
    }

    const activeCount = incidents.filter(b => ['pending', 'accepted', 'arrived', 'enroute'].includes(b.status)).length;
    let selectedIncident = incidents.length > 0 ? incidents[0] : null;

    container.innerHTML = `
      <div class="stats-strip" style="margin-bottom: 24px;">
        <div class="glass-panel stat-card">
          <div class="stat-icon-wrapper" style="background: rgba(255, 59, 48, 0.1); color: var(--color-emergency);">
            <i class="fa-solid fa-triangle-exclamation" ></i>
          </div>
          <div>
            <div class="stat-value" style="color: var(--color-emergency);">${activeCount} Active</div>
            <div class="stat-label">Active Sirens</div>
          </div>
        </div>

        <div class="glass-panel stat-card">
          <div class="stat-icon-wrapper" style="background: rgba(0, 210, 255, 0.1); color: var(--color-medical);">
            <i class="fa-solid fa-users" ></i>
          </div>
          <div>
            <div class="stat-value">${usersList.length} Total</div>
            <div class="stat-label">Registered Users</div>
          </div>
        </div>

        <div class="glass-panel stat-card">
          <div class="stat-icon-wrapper" style="background: rgba(52, 199, 89, 0.1); color: var(--color-success);">
            <i class="fa-solid fa-truck-medical" ></i>
          </div>
          <div>
            <div class="stat-value">${driversList.length} Units</div>
            <div class="stat-label">Fleet Size</div>
          </div>
        </div>

        <div class="glass-panel stat-card">
          <div class="stat-icon-wrapper" style="background: rgba(255, 255, 255, 0.05); color: #fff;">
            <i class="fa-solid fa-list" ></i>
          </div>
          <div>
            <div class="stat-value">${incidents.length} Calls</div>
            <div class="stat-label">Total Logged</div>
          </div>
        </div>
      </div>

      <div class="glass-panel" style="margin-bottom: 24px; padding: 0;">
        <div class="admin-tabs" style="display: flex; border-bottom: 1px solid var(--border-glass);">
          <button class="admin-tab-btn active" data-tab="tab-emergencies" style="padding: 16px 24px; background: none; border: none; color: #fff; font-weight: 800; cursor: pointer; border-bottom: 2px solid var(--color-medical);">🚨 Monitor Emergencies</button>
          <button class="admin-tab-btn" data-tab="tab-users" style="padding: 16px 24px; background: none; border: none; color: var(--text-secondary); font-weight: 800; cursor: pointer;">👥 Manage Users</button>
          <button class="admin-tab-btn" data-tab="tab-ambulances" style="padding: 16px 24px; background: none; border: none; color: var(--text-secondary); font-weight: 800; cursor: pointer;">🚑 Manage Ambulances</button>
          <button class="admin-tab-btn" data-tab="tab-hospitals" style="padding: 16px 24px; background: none; border: none; color: var(--text-secondary); font-weight: 800; cursor: pointer;">🏥 Manage Hospitals</button>
        </div>
      </div>

      <div class="dashboard-grid">
        
        <!-- SIDEBAR -->
        <div class="dashboard-sidebar">
          
          <!-- TAB: EMERGENCIES SIDEBAR -->
          <div class="admin-tab-content tab-emergencies">
            <div class="glass-panel" style="padding: 24px;">
              <h3 style="font-size: 1.05rem; font-weight: 800; margin-bottom: 16px; display: flex; align-items: center; gap: 8px;">
                <i class="fa-solid fa-list"  style="color: var(--color-medical);"></i> Call Operations Logs
              </h3>

              <div class="active-emergencies-list" style="max-height: 480px; overflow-y: auto;" id="admin-incidents-list">
                ${incidents.length === 0 ? `
                  <div style="text-align: center; color: var(--text-secondary); font-size: 0.8rem; padding: 20px 0;">
                    🟢 Operational Grid calm.
                  </div>
                ` : incidents.map((inc, idx) => `
                  <div class="emergency-item ${idx === 0 ? 'emergency-item-active' : ''}" data-booking-id="${inc.id}" style="opacity: ${['completed', 'cancelled'].includes(inc.status) ? 0.6 : 1}">
                    <div>
                      <div class="emergency-item-title">${inc.emergency_type}</div>
                      <div class="emergency-item-meta">
                        <span>Patient: ${inc.patient_name || 'Victim'}</span>
                        <span>Hosp: ${inc.hospital_name?.slice(0, 10)}...</span>
                      </div>
                    </div>
                    <span class="badge ${inc.status === 'completed' ? 'badge-success' : inc.status === 'cancelled' ? 'badge-muted' : 'badge-critical'}">${inc.status}</span>
                  </div>
                `).join('')}
              </div>
            </div>
            
            ${selectedIncident ? `
              <div style="display: flex; flex-direction: column; gap: 10px; margin-top: 16px;">
                <div style="font-size: 0.78rem; color: var(--text-secondary); font-weight: 600; display: flex; justify-content: space-between;">
                  <span>Audit Telemetry Feed:</span>
                  <span style="color: white;" id="admin-telemetry-name">${selectedIncident.patient_name}</span>
                </div>
                <div class="glass-panel" style="padding: 24px; display: flex; flex-direction: column; gap: 16px;">
                  <div style="height: 60px; width: 100%;">
                    <svg id="${mapId}-ecg-wave" style="width: 100%; height: 100%; background: rgba(0,0,0,0.1); border-radius: 8px;"></svg>
                  </div>
                </div>
                
                <!-- Manual Dispatch Override -->
                <div class="glass-panel" style="padding: 16px; margin-top: 8px; background: rgba(255, 149, 0, 0.05); border: 1px solid rgba(255, 149, 0, 0.2);">
                  <h4 style="font-size: 0.9rem; font-weight: 800; color: var(--color-warning); margin-bottom: 12px;">
                    <i class="fa-solid fa-tower-broadcast"></i> Manual Dispatch Override
                  </h4>
                  
                  <div class="input-group" style="margin-bottom: 12px;">
                    <label class="input-label">Assign Ambulance Driver</label>
                    <select class="input-field" id="admin-dispatch-driver-select" style="background: rgba(0,0,0,0.2);">
                      <option value="">-- Select Available Unit --</option>
                      ${driversList.filter(d => d.availability_status).map(d => `<option value="${d.id}">${d.name || d.full_name} (${d.vehicle_number})</option>`).join('')}
                    </select>
                  </div>
                  
                  <div class="input-group" style="margin-bottom: 16px;">
                    <label class="input-label">Override Incident Status</label>
                    <select class="input-field" id="admin-dispatch-status-select" style="background: rgba(0,0,0,0.2);">
                      <option value="pending" ${selectedIncident.status === 'pending' ? 'selected' : ''}>Pending Dispatch</option>
                      <option value="accepted" ${selectedIncident.status === 'accepted' ? 'selected' : ''}>Accepted</option>
                      <option value="enroute" ${selectedIncident.status === 'enroute' ? 'selected' : ''}>En Route</option>
                      <option value="arrived" ${selectedIncident.status === 'arrived' ? 'selected' : ''}>Arrived at Hospital</option>
                      <option value="completed" ${selectedIncident.status === 'completed' ? 'selected' : ''}>Completed</option>
                      <option value="cancelled" ${selectedIncident.status === 'cancelled' ? 'selected' : ''}>Cancelled</option>
                    </select>
                  </div>

                  <button type="button" class="btn-primary" id="admin-dispatch-submit-btn" style="width: 100%; font-size: 0.85rem; padding: 10px;">
                    Force Update Incident
                  </button>
                </div>
              </div>
            ` : ''}
          </div>

          <!-- TAB: USERS SIDEBAR -->
          <div class="admin-tab-content tab-users" style="display: none;">
            <div class="glass-panel" style="padding: 24px;">
              <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 16px;">
                <h3 style="font-size: 1.05rem; font-weight: 800; margin: 0;">System Users List</h3>
                <select id="admin-user-filter" class="input-field" style="width: auto; padding: 4px 8px; background: rgba(0,0,0,0.2);">
                  <option value="all">All</option>
                  <option value="patient">Patient</option>
                  <option value="doctor">Doctor</option>
                  <option value="driver">Driver</option>
                  <option value="hospital">Hospital</option>
                  <option value="admin">Admin</option>
                </select>
              </div>
              <div style="max-height: 500px; overflow-y: auto; display: flex; flex-direction: column; gap: 12px;">
                ${usersList.map(u => `
                  <div class="admin-user-item" data-role="${u.role || 'unknown'}" style="padding: 12px; border: 1px solid var(--border-glass); border-radius: 8px; background: rgba(255,255,255,0.02);">
                    <div style="font-weight: 700; font-size: 0.95rem;">${u.full_name || u.name || 'Unknown'}</div>
                    <div style="font-size: 0.75rem; color: var(--text-secondary); margin-bottom: 6px;">${u.email}</div>
                    <span class="badge ${u.role === 'admin' ? 'badge-critical' : 'badge-success'}">${(u.role || 'unknown').toUpperCase()}</span>
                  </div>
                `).join('')}
              </div>
            </div>
          </div>

          <!-- TAB: AMBULANCES SIDEBAR -->
          <div class="admin-tab-content tab-ambulances" style="display: none;">
            <div class="glass-panel" style="padding: 24px;">
              <h3 style="font-size: 1.05rem; font-weight: 800; margin-bottom: 16px;">Fleet Management</h3>
              <div style="max-height: 500px; overflow-y: auto; display: flex; flex-direction: column; gap: 12px;">
                ${driversList.length === 0 ? '<div style="color:var(--text-secondary); font-size:0.8rem;">No registered drivers.</div>' : ''}
                ${driversList.map(d => `
                  <div style="padding: 12px; border: 1px solid var(--border-glass); border-radius: 8px; background: rgba(255,255,255,0.02);">
                    <div style="display: flex; justify-content: space-between; margin-bottom: 4px;">
                      <div style="font-weight: 700; font-size: 0.95rem;">${d.full_name || d.name}</div>
                      <span class="badge badge-success">${d.availability_status ? 'Available' : 'Busy'}</span>
                    </div>
                    <div style="font-size: 0.75rem; color: var(--text-secondary);">Vehicle: ${d.vehicle_number || 'N/A'} | License: ${d.license_number || 'N/A'}</div>
                  </div>
                `).join('')}
              </div>
            </div>
          </div>

          <!-- TAB: HOSPITALS SIDEBAR -->
          <div class="admin-tab-content tab-hospitals" style="display: none;">
            <div class="glass-panel" style="padding: 24px;">
              <h3 style="font-size: 1.05rem; font-weight: 800; margin-bottom: 16px;">Regional Hospital Capacities</h3>
              <div style="max-height: 500px; overflow-y: auto; display: flex; flex-direction: column; gap: 12px;">
                ${hospitalsCached.map(h => {
                  const pct = ((h.total_beds - h.available_beds) / h.total_beds) * 100;
                  return `
                  <div class="glass-panel" style="padding: 12px; border: 1px solid var(--border-glass); border-radius: 8px; background: rgba(255,255,255,0.02); display: flex; flex-direction: column; gap: 8px;">
                    <div>
                      <div style="font-weight: 700; font-size: 0.95rem;">${h.hospital_name || h.name || 'Unknown Hospital'}</div>
                      <div style="font-size: 0.75rem; color: var(--text-secondary);">${h.address}</div>
                    </div>
                    
                    <div style="display: flex; justify-content: space-between; align-items: center; font-size: 0.75rem;">
                      <span>Available Ward Beds:</span>
                      <div style="display: flex; align-items: center; gap: 8px;">
                        <span style="font-weight: 800; color: ${pct > 80 ? 'var(--color-emergency)' : 'var(--color-success)'};">${h.available_beds} / ${h.total_beds}</span>
                        <button class="btn-secondary admin-hosp-bed-btn" data-action="dec" data-id="${h.id}" style="padding: 2px 6px;">-</button>
                        <button class="btn-secondary admin-hosp-bed-btn" data-action="inc" data-id="${h.id}" style="padding: 2px 6px;">+</button>
                      </div>
                    </div>
                  </div>
                `}).join('')}
              </div>
            </div>
          </div>
        </div>

        <!-- MAIN MAP & ANALYTICS AREA -->
        <div class="dashboard-main">
          <!-- Global tracking Leaflet Map -->
          <div class="map-container-wrapper" id="${mapId}"></div>

          <!-- Analytical visual Progress charts using Custom SVGs -->
          <div class="glass-panel admin-tab-content tab-emergencies" style="padding: 24px; margin-top: 24px;">
            <h3 style="font-size: 1.15rem; font-weight: 800; margin-bottom: 20px; display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
              System Command Analytics Dashboard
            </h3>
            <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 24px;">
              
              <!-- SVG charts -->
              <div class="glass-panel" style="padding: 16px; background: rgba(255,255,255,0.01);">
                <h4 style="font-size: 0.85rem; font-weight: 700; color: var(--text-secondary); margin-bottom: 16px;">Daily Callout Incident Frequency</h4>
                <div style="height: 140px; display: flex; align-items: flex-end; justify-content: space-between; padding: 10px 0;">
                  ${[12, 18, 15, 24, 8, 19, incidents.length].map((val, idx) => {
                    const pct = Math.min((val / 30) * 100, 100);
                    const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Today'];
                    return `
                      <div style="display: flex; flex-direction: column; align-items: center; flex: 1; gap: 8px;">
                        <div style="font-size: 0.72rem; font-weight: 800;">${val}</div>
                        <div style="width: 18px; height: ${pct}px; background: linear-gradient(to top, var(--color-emergency) 30%, var(--color-warning) 100%); border-radius: 4px 4px 0 0; box-shadow: 0 0 10px rgba(255,59,48,0.15);"></div>
                        <div style="font-size: 0.68rem; color: var(--text-muted); font-weight: 600;">${days[idx]}</div>
                      </div>
                    `;
                  }).join('')}
                </div>
              </div>

              <!-- Hospital progresses -->
              <div class="glass-panel" style="padding: 16px; background: rgba(255,255,255,0.01);">
                <h4 style="font-size: 0.85rem; font-weight: 700; color: var(--text-secondary); margin-bottom: 16px;">Regional Beds Utilization Rate</h4>
                <div style="display: flex; flex-direction: column; gap: 12px;">
                  ${hospitalsCached.map(h => {
                    const used = h.total_beds - h.available_beds;
                    const pct = Math.min((used / h.total_beds) * 100, 100);
                    return `
                      <div>
                        <div style="display: flex; justify-content: space-between; font-size: 0.75rem; margin-bottom: 4px;">
                          <span style="font-weight: 700;">${(h.hospital_name || h.name || 'Unknown').slice(0, 16)}...</span>
                          <span style="color: ${pct > 80 ? 'var(--color-emergency)' : 'var(--color-success)'}; font-weight: 800;">${used}/${h.total_beds} Beds (${Math.round(pct)}%)</span>
                        </div>
                        <div style="height: 8px; background: var(--bg-tertiary); border-radius: 10px; overflow: hidden; border: 1px solid var(--border-glass);">
                          <div style="height: 100%; width: ${pct}%; background: ${pct > 80 ? 'var(--color-emergency)' : 'var(--color-success)'}; border-radius: 10px;"></div>
                        </div>
                      </div>
                    `;
                  }).join('')}
                </div>
              </div>
            </div>

            <!-- Chat Audit Log -->
            <div class="glass-panel" style="margin-top: 24px; padding: 24px;">
              <h3 style="font-size: 1.15rem; font-weight: 800; margin-bottom: 20px; display: flex; align-items: center; gap: 8px;">
                <i class="fa-solid fa-satellite-dish" style="color: var(--color-medical);"></i> Network Comms Audit Log
              </h3>
              <div style="height: 150px; overflow-y: auto; background: rgba(0,0,0,0.3); border-radius: 8px; padding: 16px; display: flex; flex-direction: column; gap: 8px; border: 1px solid var(--border-glass);">
                ${chatMessagesLog.length === 0 ? '<div style="color:var(--text-secondary); font-size:0.8rem; text-align:center;">No communications intercepted on the secure channel.</div>' : ''}
                ${chatMessagesLog.map(msg => `
                  <div style="font-size: 0.8rem; padding: 8px; border-left: 3px solid ${msg.sender === 'System Operator' ? 'var(--color-medical)' : 'var(--color-warning)'}; background: rgba(255,255,255,0.02); border-radius: 4px;">
                    <span style="font-weight: 700; color: var(--text-secondary);">[${new Date(msg.timestamp).toLocaleTimeString()}] ${msg.sender}:</span> 
                    <span style="color: #fff;">${msg.text}</span>
                  </div>
                `).join('')}
              </div>
            </div>
          </div>
        </div>
      </div>
    `;

    // Map initialization
    setTimeout(() => {
      const mapDiv = document.getElementById(mapId);
      if (mapDiv) {
        window.maps.initMap(mapDiv, mapId);
        window.maps.updateTracker(mapId, selectedIncident ? { lat: selectedIncident.pickup_lat, lng: selectedIncident.pickup_lng } : null, selectedIncident, selectedIncident ? { lat: selectedIncident.driver_lat, lng: selectedIncident.driver_lng } : null, selectedIncident ? selectedIncident.status : 'pending', hospitalsCached);
      }
    }, 100);

    if (selectedIncident) {
      setTimeout(() => {
        window.telemetry.startECG(`${mapId}-ecg-wave`, selectedIncident.vitals?.heartRate || 82);
      }, 200);
    }

    // click listeners binding
    setTimeout(() => {
      // Tab switcher logic
      container.querySelectorAll('.admin-tab-btn').forEach(btn => {
        btn.addEventListener('click', () => {
          // Reset styles
          container.querySelectorAll('.admin-tab-btn').forEach(b => {
            b.classList.remove('active');
            b.style.color = 'var(--text-secondary)';
            b.style.borderBottom = 'none';
          });
          btn.classList.add('active');
          btn.style.color = '#fff';
          btn.style.borderBottom = '2px solid var(--color-medical)';

          // Hide all contents
          container.querySelectorAll('.admin-tab-content').forEach(c => c.style.display = 'none');
          
          // Show target contents
          const tabClass = btn.getAttribute('data-tab');
          container.querySelectorAll('.' + tabClass).forEach(c => c.style.display = 'block');
        });
      });

      // Emergencies List clicks
      container.querySelectorAll('#admin-incidents-list .emergency-item').forEach(item => {
        item.addEventListener('click', async () => {
          container.querySelectorAll('#admin-incidents-list .emergency-item').forEach(i => i.classList.remove('emergency-item-active'));
          item.classList.add('emergency-item-active');
          
          const bookingId = item.getAttribute('data-booking-id');
          selectedIncident = incidents.find(b => b.id === bookingId);

          if (selectedIncident) {
            document.getElementById('admin-telemetry-name').innerText = selectedIncident.patient_name;
            window.telemetry.startECG(`${mapId}-ecg-wave`, selectedIncident.vitals?.heartRate || 82);
            window.maps.updateTracker(mapId, { lat: selectedIncident.pickup_lat, lng: selectedIncident.pickup_lng }, selectedIncident, { lat: selectedIncident.driver_lat, lng: selectedIncident.driver_lng }, selectedIncident.status, hospitalsCached);
          }
        });
      });
      // Dispatch Override Submit
      const dispatchBtn = container.querySelector('#admin-dispatch-submit-btn');
      if (dispatchBtn && selectedIncident) {
        dispatchBtn.addEventListener('click', async () => {
          const driverId = container.querySelector('#admin-dispatch-driver-select').value;
          const newStatus = container.querySelector('#admin-dispatch-status-select').value;
          
          try {
            await window.api.updateBookingStatus(selectedIncident.id, newStatus, driverId || undefined);
            window.showToast("Dispatch Override", `Incident status force-updated to ${newStatus.toUpperCase()}`, "success");
            
            // Re-render
            renderAdminView(container);
          } catch(e) {
            window.showToast("Override Error", e.message, "error");
          }
        });
      }

      // Admin Hospital Capacity Overrides
      container.querySelectorAll('.admin-hosp-bed-btn').forEach(btn => {
        btn.addEventListener('click', async () => {
          const action = btn.getAttribute('data-action');
          const hospId = btn.getAttribute('data-id');
          const hosp = hospitalsCached.find(h => h.id === hospId);
          if (!hosp) return;

          let newCount = hosp.available_beds + (action === 'inc' ? 1 : -1);
          if (newCount < 0) newCount = 0;
          if (newCount > hosp.total_beds) newCount = hosp.total_beds;

          try {
            const updated = await window.api.updateHospitalBeds(hosp.id, newCount, hosp.icu_beds_available, hosp.capacity_status);
            if (updated) {
              hospitalsCached = hospitalsCached.map(h => h.id === updated.id ? updated : h);
              if (window.showToast) window.showToast('Admin Override', `Capacity for ${updated.name} updated to ${newCount}`, 'success');
              renderAdminView(container);
            }
          } catch (e) { console.error(e); }
        });
      });

      // Admin User Filter
      const userFilter = container.querySelector('#admin-user-filter');
      if (userFilter) {
        userFilter.addEventListener('change', (e) => {
          const role = e.target.value.toLowerCase();
          container.querySelectorAll('.admin-user-item').forEach(item => {
            if (role === 'all' || item.getAttribute('data-role').toLowerCase() === role) {
              item.style.display = 'block';
            } else {
              item.style.display = 'none';
            }
          });
        });
      }

    }, 100);
  }

  // ==========================================
  // 🧪 DEVELOPER SPLIT-SCREEN SIMULATOR GRIDS RENDER
  // ==========================================
  function renderSplitSimulatorGrid() {
    // 1. Patient column container
    const patientCol = document.getElementById('sim-patient-container');
    renderPatientView(patientCol);

    // 2. Driver column container
    const driverCol = document.getElementById('sim-driver-container');
    renderDriverView(driverCol);

    // 3. Hospital column container
    const hospitalCol = document.getElementById('sim-hospital-container');
    renderHospitalView(hospitalCol);
  }

})();
