// Gateway Database & Realtime API Abstractions
// Dual Support: Live Supabase Postgres Client & Zero-Config Local Sandbox fallback

(function () {
  const STORAGE_KEY_URL = 'rapidaid_supabase_url';
  const STORAGE_KEY_KEY = 'rapidaid_supabase_key';

  // Master local mock database state for Sandbox fallbacks
  const defaultMockDB = {
    users: [
      { id: 'usr_patient_1', email: 'patient@ambulance.com', password: 'password', name: 'Alex Mercer', role: 'patient', phone: '+1 (555) 010-1234' },
      { id: 'usr_driver_1', email: 'driver1@ambulance.com', password: 'password', name: 'Marcus Brody', role: 'driver', phone: '+1 (555) 019-4402', vehicle_number: 'AMB-NYC-402', rating: 4.9, lat: 40.7484, lng: -73.9857 },
      { id: 'usr_hospital_1', email: 'metro@hospital.com', password: 'password', name: 'Metro General Staff', role: 'hospital', hospital_id: 'hosp_metro_1' },
      { id: 'usr_admin_1', email: 'admin@ambulance.com', password: 'password', name: 'Command Center Admin', role: 'admin' }
    ],
    hospitals: [
      {
        id: 'hosp_metro_1',
        name: 'Metro General Trauma Center',
        lat: 40.7356,
        lng: -73.9903,
        total_beds: 50,
        available_beds: 12,
        trauma_rooms: [
          { id: 'T-101', status: 'ready', assignedDoctor: '' },
          { id: 'T-102', status: 'occupied', assignedDoctor: 'Dr. Gregory House' },
          { id: 'T-103', status: 'ready', assignedDoctor: '' }
        ]
      },
      {
        id: 'hosp_cityhope_1',
        name: 'City Hope Emergency Hospital',
        lat: 40.7201,
        lng: -73.9512,
        total_beds: 30,
        available_beds: 8,
        trauma_rooms: [
          { id: 'ER-1', status: 'ready', assignedDoctor: '' },
          { id: 'ER-2', status: 'ready', assignedDoctor: '' }
        ]
      },
      {
        id: 'hosp_mercy_1',
        name: 'Mercy Cardiovascular Center',
        lat: 40.7422,
        lng: -74.0041,
        total_beds: 40,
        available_beds: 15,
        trauma_rooms: [
          { id: 'B-201', status: 'ready', assignedDoctor: '' }
        ]
      }
    ],
    bookings: []
  };

  let localMockDB = defaultMockDB;
  try {
    const savedDB = localStorage.getItem('rapidaid_sandbox_db');
    if (savedDB) {
      localMockDB = JSON.parse(savedDB);
    }
  } catch(e) {}
  
  function saveSandboxDB() {
    localStorage.setItem('rapidaid_sandbox_db', JSON.stringify(localMockDB));
  }

  // --- Supabase Credential Resolution ---
  // Priority: localStorage > window.VITE_ENV > hardcoded fallback
  const HARDCODED_URL  = 'https://tmdwkbqlsewezrgeutcr.supabase.co';
  const HARDCODED_KEY  = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InRtZHdrYnFsc2V3ZXpyZ2V1dGNyIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODAwMzU4ODcsImV4cCI6MjA5NTYxMTg4N30.5ymNBneLD5yfhlNX78or-tg7FBOQlq14F5BIIXt1bmk';

  let envUrl = (window.VITE_ENV && window.VITE_ENV.SUPABASE_URL && window.VITE_ENV.SUPABASE_URL !== '%VITE_SUPABASE_URL%')
    ? window.VITE_ENV.SUPABASE_URL : HARDCODED_URL;
  let envKey = (window.VITE_ENV && window.VITE_ENV.SUPABASE_ANON_KEY && window.VITE_ENV.SUPABASE_ANON_KEY !== '%VITE_SUPABASE_ANON_KEY%')
    ? window.VITE_ENV.SUPABASE_ANON_KEY : HARDCODED_KEY;

  let supabaseUrl = localStorage.getItem(STORAGE_KEY_URL) || envUrl;
  let supabaseKey = localStorage.getItem(STORAGE_KEY_KEY) || envKey;
  let supabaseClient = null;

  window.isSandboxMode = true;

  function initSupabaseClient() {
    if (!window.supabase) {
      console.warn('⚠️ Supabase CDN not yet loaded. Retrying in 500ms...');
      setTimeout(initSupabaseClient, 500);
      return;
    }
    if (supabaseUrl && supabaseKey) {
      try {
        new URL(supabaseUrl); // Validate URL format
        supabaseClient = window.supabase.createClient(supabaseUrl, supabaseKey);
        window.isSandboxMode = false;
        console.log('⚡ Supabase connected to:', supabaseUrl);
        // Persist for next session
        localStorage.setItem(STORAGE_KEY_URL, supabaseUrl);
        localStorage.setItem(STORAGE_KEY_KEY, supabaseKey);
      } catch (err) {
        console.error('❌ Supabase init failed, using Sandbox mode:', err.message);
        localStorage.removeItem(STORAGE_KEY_URL);
        localStorage.removeItem(STORAGE_KEY_KEY);
        window.isSandboxMode = true;
      }
    } else {
      console.log('🤖 No credentials found. Sandbox Mode Active.');
    }
  }

  // Run immediately — will retry if CDN not ready
  initSupabaseClient();


  // Exponential Backoff Retry Wrapper for Supabase queries
  async function withRetry(apiCall, maxRetries = 3) {
    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      try {
        const { data, error } = await apiCall();
        if (error && error.message === 'Failed to fetch') {
          throw new TypeError('Failed to fetch'); 
        }
        if (error) throw error;
        return data;
      } catch (err) {
        if (err.message === 'Failed to fetch' || err instanceof TypeError) {
          if (attempt === maxRetries) {
            if (window.showToast) window.showToast("Network Blocked", "Connection blocked. Please disable Adblockers or Brave Shields.", "error");
            throw new Error('Network permanently unreachable. Please disable adblockers or check your connection.');
          }
          const waitTime = Math.pow(2, attempt - 1) * 1000;
          console.warn(`[Network] Retrying in ${waitTime}ms... (Attempt ${attempt}/${maxRetries})`);
          await new Promise(resolve => setTimeout(resolve, waitTime));
        } else {
          throw err;
        }
      }
    }
  }

  // Unified window.api methods exposed transparently to UI pages
  window.api = {
    // Save live credentials and hot-reload
    saveConnection: function (url, key) {
      if (url && key) {
        try {
          // Strictly parse the URL to extract only the origin (e.g. https://xyz.supabase.co)
          const parsed = new URL(url.trim());
          const cleanUrl = parsed.origin;
          
          localStorage.setItem(STORAGE_KEY_URL, cleanUrl);
          localStorage.setItem(STORAGE_KEY_KEY, key.trim());
        } catch (e) {
          alert('Invalid Supabase URL format. It must start with https://');
          return;
        }
      } else {
        localStorage.removeItem(STORAGE_KEY_URL);
        localStorage.removeItem(STORAGE_KEY_KEY);
      }
      window.location.reload();
    },

    getConnectionKeys: function () {
      return { url: supabaseUrl || '', key: supabaseKey || '' };
    },

    // Session status check
    getCurrentUser: function () {
      try {
        const stored = localStorage.getItem('rapidaid_session');
        return stored ? JSON.parse(stored) : null;
      } catch (e) {
        localStorage.removeItem('rapidaid_session');
        return null;
      }
    },

    // Secure Authentications
    login: async function (email, password, fallbackRole = 'patient') {
      const isRateLimitError = (err) => {
        if (!err) return false;
        const msg = (err.message || '').toLowerCase();
        return msg.includes('rate limit') || msg.includes('exceeded') || err.status === 429;
      };

      if (!window.isSandboxMode) {
        // Live Supabase Authentications
        try {
          const { data, error } = await supabaseClient.auth.signInWithPassword({ email, password });
          if (error) {
            if (isRateLimitError(error)) {
              console.warn("Supabase Auth rate limit hit. Switching to Sandbox Mode for user:", email);
              window.isSandboxMode = true;
              if (window.showToast) {
                window.showToast("Rate Limit Fallback", "Live database rate limit exceeded. Seamlessly switched to Sandbox Mode.", "warning");
              }
              const connStatusText = document.getElementById('connection-status-text');
              if (connStatusText) {
                connStatusText.innerText = 'Sandbox Mode (Rate Fallback)';
                connStatusText.parentElement.style.color = 'var(--color-warning)';
              }
              return await this.login(email, password, fallbackRole);
            }

            if (error.message.includes('Failed to fetch') || error.message.includes('NetworkError') || error.message.includes('network')) {
              console.warn("Supabase unreachable (network/adblock). Auto-switching to Sandbox Mode.");
              window.isSandboxMode = true;
              if (window.showToast) window.showToast("Sandbox Mode Active", "Live server unreachable — logging you in via Sandbox Mode.", "info");
              return await this.login(email, password, fallbackRole);
            }
            if (error.message.includes('Email not confirmed')) {
              console.warn("Email confirmation required. Auto-switching to Sandbox Mode.");
              window.isSandboxMode = true;
              if (window.showToast) window.showToast("Sandbox Mode Active", "Email verification pending — logging you in via Sandbox Mode.", "info");
              return await this.login(email, password, fallbackRole);
            }
            if (error.message.includes('Invalid login credentials')) {
              throw new Error('Incorrect email or password. Please try again.');
            }
            // Any other error: fallback to sandbox so user is never blocked
            console.warn("Supabase login error, falling back to Sandbox:", error.message);
            window.isSandboxMode = true;
            return await this.login(email, password, fallbackRole);
          }

          // Fetch custom role details from Users table
          const { data: profile, error: profError } = await supabaseClient
            .from('users')
            .select('*')
            .eq('id', data.user.id)
            .single();

          if (profError) {
            // Table missing — fall back to sandbox gracefully
            console.warn('users table missing, switching to Sandbox Mode.');
            window.isSandboxMode = true;
            return await this.login(email, password, fallbackRole);
          }
          
          const sessionUser = { id: data.user.id, email: data.user.email, name: profile.full_name, role: profile.role, phone: profile.phone, vehicle_number: profile.vehicle_number, hospital_id: profile.hospital_id, rating: profile.rating, lat: profile.lat, lng: profile.lng };
          localStorage.setItem('rapidaid_session', JSON.stringify(sessionUser));
          return sessionUser;
        } catch (err) {
          // Catch-all: any network/auth error silently falls back to Sandbox
          console.warn("Login catch-all fallback to Sandbox:", err.message);
          window.isSandboxMode = true;
          if (window.showToast) window.showToast("Sandbox Mode Active", "Live server unreachable — you are now in Sandbox Mode.", "info");
          return await this.login(email, password, fallbackRole);
        }
      }

      // Simulate Sandbox logins (or fallback from live)
      let user = localMockDB.users.find(u => u.email === email && u.password === password);
      if (!user) {
        // If email already registered but with wrong password, raise error
        const emailExists = localMockDB.users.some(u => u.email === email);
        if (emailExists) {
          throw new Error('Incorrect password for this sandbox account.');
        }

        // Auto-create on-the-fly to support unlimited entering of emails
        user = {
          id: `usr_${Math.random().toString(36).substr(2, 9)}`,
          email: email,
          password: password,
          name: email.split('@')[0].replace(/[^a-zA-Z0-9]/g, ' ').replace(/\b\w/g, c => c.toUpperCase()) || 'Demo User',
          role: fallbackRole,
          phone: '+1 (555) 010-' + Math.floor(1000 + Math.random() * 9000),
          rating: 4.8,
          lat: 40.7306 + (Math.random() - 0.5) * 0.04,
          lng: -73.9352 + (Math.random() - 0.5) * 0.04
        };

        if (fallbackRole === 'driver') {
          user.vehicle_number = 'AMB-NYC-' + Math.floor(100 + Math.random() * 900);
        } else if (fallbackRole === 'hospital') {
          user.hospital_id = 'hosp_metro_1';
        }

        localMockDB.users.push(user);
        saveSandboxDB();
        
        if (window.showToast) {
          window.showToast("Sandbox Profile Created", `Created a new sandbox profile for role: ${fallbackRole}`, "success");
        }
      }
      
      const sessionUser = { id: user.id, email: user.email, name: user.name, role: user.role, phone: user.phone, vehicle_number: user.vehicle_number, hospital_id: user.hospital_id, rating: user.rating, lat: user.lat, lng: user.lng };
      localStorage.setItem('rapidaid_session', JSON.stringify(sessionUser));
      return sessionUser;
    },

    register: async function (payload) {
      const isRateLimitError = (err) => {
        if (!err) return false;
        const msg = (err.message || '').toLowerCase();
        return msg.includes('rate limit') || msg.includes('exceeded') || err.status === 429;
      };

      if (!window.isSandboxMode) {
        // Live Supabase Registrations
        try {
          // Pass full profile as metadata so the DB trigger creates a complete public.users row
          const { data, error } = await supabaseClient.auth.signUp({
            email: payload.email,
            password: payload.password,
            options: {
              data: {
                full_name: payload.name,
                role: payload.role,
                phone: payload.phone || '',
                vehicle_number: payload.vehicleNumber || '',
                hospital_id: payload.hospitalId || ''
              }
            }
          });

          if (error) {
            if (isRateLimitError(error)) {
              console.warn("Supabase Auth rate limit hit on signup. Switching to Sandbox Mode.");
              window.isSandboxMode = true;
              if (window.showToast) window.showToast("Rate Limit Fallback", "Live database rate limit exceeded. Seamlessly switched to Sandbox Mode.", "warning");
              return await this.register(payload);
            }
            if (error.message.includes('Failed to fetch') || error.message.includes('NetworkError') || error.message.includes('network')) {
              console.warn("Supabase unreachable on signup. Auto-switching to Sandbox Mode.");
              window.isSandboxMode = true;
              if (window.showToast) window.showToast("Sandbox Mode Active", "Live server unreachable — creating your account in Sandbox Mode.", "info");
              return await this.register(payload);
            }
            if (error.message.includes('already registered') || error.message.includes('User already registered')) {
              if (window.showToast) window.showToast("Account Exists", "Email already registered. Auto-logging you in...", "info");
              return await this.login(payload.email, payload.password, payload.role);
            }
            console.warn("Supabase signup error, falling back to Sandbox:", error.message);
            window.isSandboxMode = true;
            if (window.showToast) window.showToast("Sandbox Mode Active", "Could not reach live server — creating your account in Sandbox Mode.", "info");
            return await this.register(payload);
          }

          // Upsert full profile into public.users (handles trigger race condition)
          const profileRow = {
            id: data.user.id,
            full_name: payload.name,
            email: payload.email,
            role: payload.role,
            phone: payload.phone || null,
            vehicle_number: payload.vehicleNumber || null,
            hospital_id: payload.hospitalId || null,
            rating: 5.0,
            lat: 40.7306 + (Math.random() - 0.5) * 0.04,
            lng: -73.9352 + (Math.random() - 0.5) * 0.04
          };

          const { error: profError } = await supabaseClient
            .from('users')
            .upsert([profileRow], { onConflict: 'id' });

          if (profError) {
            console.warn('users upsert failed, switching to Sandbox Mode:', profError.message);
            window.isSandboxMode = true;
            return await this.register(payload);
          }

          // Small delay to let auth session settle, then login
          await new Promise(r => setTimeout(r, 800));
          try {
            return await this.login(payload.email, payload.password, payload.role);
          } catch (loginErr) {
            console.warn("Post-registration login failed, switching to Sandbox:", loginErr.message);
            window.isSandboxMode = true;
            return await this.register(payload);
          }
        } catch (err) {
          console.warn("Register catch-all fallback to Sandbox:", err.message);
          window.isSandboxMode = true;
          if (window.showToast) window.showToast("Sandbox Mode Active", "Live server unreachable — your account was created in Sandbox Mode.", "info");
          return await this.register(payload);
        }
      }

      // Simulate Sandbox registrations
      const exists = localMockDB.users.some(u => u.email === payload.email);
      if (exists) {
        if (window.showToast) window.showToast("Account Exists", "Email already registered. Auto-logging you in...", "info");
        return await this.login(payload.email, payload.password, payload.role);
      }

      const newUser = {
        id: `usr_${Math.random().toString(36).substr(2, 9)}`,
        email: payload.email,
        password: payload.password,
        name: payload.name,
        role: payload.role,
        phone: payload.phone,
        vehicle_number: payload.vehicleNumber,
        hospital_id: payload.hospitalId,
        rating: 4.8,
        lat: 40.7306 + (Math.random() - 0.5) * 0.04,
        lng: -73.9352 + (Math.random() - 0.5) * 0.04
      };
      localMockDB.users.push(newUser); saveSandboxDB();
      
      const sessionUser = { id: newUser.id, email: newUser.email, name: newUser.name, role: newUser.role, phone: newUser.phone, vehicle_number: newUser.vehicle_number, hospital_id: newUser.hospital_id, rating: newUser.rating, lat: newUser.lat, lng: newUser.lng };
      localStorage.setItem('rapidaid_session', JSON.stringify(sessionUser));
      return sessionUser;
    },

    logout: function () {
      localStorage.removeItem('rapidaid_session');
      if (!window.isSandboxMode && supabaseClient) {
        supabaseClient.auth.signOut();
      }
    },

    // Fetch metropolitan hospital rosters
    fetchHospitals: async function () {
      if (window.isSandboxMode) {
        return [...localMockDB.hospitals];
      } else {
        const data = await withRetry(() => supabaseClient.from('hospitals').select('*'));
        // Parse "lat,lng" location text string into numeric lat/lng fields
        // so app code can uniformly use hosp.lat and hosp.lng in both modes
        return (data || []).map(h => {
          if (h.location && !h.lat) {
            const parts = h.location.split(',');
            h.lat = parseFloat(parts[0]) || 0;
            h.lng = parseFloat(parts[1]) || 0;
          }
          // Normalize column names from schema (hospital_name) to app usage (name)
          if (!h.name && h.hospital_name) h.name = h.hospital_name;
          return h;
        });
      }
    },

    // Update Hospital beds counters
    updateHospitalBeds: async function (hospId, newVal) {
      if (window.isSandboxMode) {
        const hosp = localMockDB.hospitals.find(h => h.id === hospId);
        if (hosp) {
          hosp.available_beds = Math.max(0, newVal);
          this.triggerRealtimeUpdate('hospital', hosp);
        }
        return hosp;
      } else {
        const { data, error } = await supabaseClient
          .from('hospitals')
          .update({ available_beds: Math.max(0, newVal) })
          .eq('id', hospId)
          .select()
          .single();
        if (error) throw error;
        return data;
      }
    },

    // Coordinate trauma rooms Surgeon allocations
    updateTraumaRoom: async function (hospId, roomId, status, doctor) {
      if (window.isSandboxMode) {
        const hosp = localMockDB.hospitals.find(h => h.id === hospId);
        if (hosp) {
          hosp.trauma_rooms = hosp.trauma_rooms.map(room => {
            if (room.id === roomId) {
              return { ...room, status, assignedDoctor: doctor };
            }
            return room;
          });
          this.triggerRealtimeUpdate('hospital', hosp);
        }
        return hosp;
      } else {
        // Fetch current rooms array
        const { data: current } = await supabaseClient.from('hospitals').select('trauma_rooms').eq('id', hospId).single();
        const updatedRooms = current.trauma_rooms.map(room => {
          if (room.id === roomId) {
            return { ...room, status, assignedDoctor: doctor };
          }
          return room;
        });

        const { data, error } = await supabaseClient
          .from('hospitals')
          .update({ trauma_rooms: updatedRooms })
          .eq('id', hospId)
          .select()
          .single();
        if (error) throw error;
        return data;
      }
    },

    // 🆘 One-click Emergency SOS Creator
    createSOS: async function (payload) {
      // Find closest hospital dynamically using Euclidean coordinate sweeps
      const hospitalsList = await this.fetchHospitals();
      let assignedHosp = null;
      let minDistance = Infinity;

      hospitalsList.forEach(hosp => {
        if (hosp.available_beds > 0) {
          const dist = Math.sqrt(Math.pow(hosp.lat - payload.pickupLocation.lat, 2) + Math.pow(hosp.lng - payload.pickupLocation.lng, 2));
          if (dist < minDistance) {
            minDistance = dist;
            assignedHosp = hosp;
          }
        }
      });

      // Default fallback if all hospitals are full
      if (!assignedHosp) assignedHosp = hospitalsList[0];

      const patient = this.getCurrentUser() || { name: 'Anonymous Victim', id: 'usr_anon_1' };

      const newBooking = {
        id: window.isSandboxMode ? `bk_${Math.random().toString(36).substr(2, 9)}` : undefined,
        patient_id: patient.id,
        patient_name: patient.name,
        pickup_lat: payload.pickupLocation.lat,
        pickup_lng: payload.pickupLocation.lng,
        emergency_type: payload.emergencyType,
        priority: payload.priority,
        status: 'pending',
        hospital_id: assignedHosp?.id,
        hospital_name: assignedHosp?.name,
        driver_id: null,
        driver_name: '',
        driver_vehicle: '',
        driver_lat: null,
        driver_lng: null,
        eta: 5,
        vitals: {
          heartRate: 88 + Math.floor(Math.random() * 20),
          oxygenLevel: 94 + Math.floor(Math.random() * 5),
          bloodPressure: '135/90'
        },
        created_at: new Date().toISOString()
      };

      if (window.isSandboxMode) {
        localMockDB.bookings.push(newBooking); saveSandboxDB();
        this.triggerRealtimeUpdate('booking', newBooking);
        
        // Auto-siren dispatcher simulation: alert driver after 1.5 seconds in sandbox
        setTimeout(() => {
          window.dispatchEvent(new CustomEvent('driver-siren-alert', { detail: newBooking }));
        }, 1500);

        return newBooking;
      } else {
        const { data, error } = await supabaseClient
          .from('bookings')
          .insert([{
            patient_id: newBooking.patient_id,
            patient_name: newBooking.patient_name,
            pickup_lat: newBooking.pickup_lat,
            pickup_lng: newBooking.pickup_lng,
            emergency_type: newBooking.emergency_type,
            priority: newBooking.priority,
            status: newBooking.status,
            hospital_id: newBooking.hospital_id,
            hospital_name: newBooking.hospital_name,
            vitals: newBooking.vitals
          }])
          .select()
          .single();

        if (error) throw error;
        return data;
      }
    },

    // Fetch active bookings
    fetchBookings: async function () {
      if (window.isSandboxMode) {
        return [...localMockDB.bookings];
      } else {
        const data = await withRetry(() => supabaseClient
          .from('bookings')
          .select('*')
          .order('created_at', { ascending: false }));
        return data;
      }
    },

    // Fetch all users (Admin only)
    fetchAllUsers: async function () {
      if (window.isSandboxMode) {
        return [...localMockDB.users];
      } else {
        const data = await withRetry(() => supabaseClient
          .from('users')
          .select('*')
          .order('created_at', { ascending: false }));
        return data;
      }
    },

    // Fetch all drivers/ambulances (Admin only)
    fetchAllDrivers: async function () {
      if (window.isSandboxMode) {
        return localMockDB.users.filter(u => u.role === 'driver').map(d => ({ ...d, availability_status: true }));
      } else {
        const data = await withRetry(() => supabaseClient
          .from('drivers')
          .select('*'));
        return data;
      }
    },

    // ----------------------------------------
    // NEW: HOSPITAL DASHBOARD APIs
    // ----------------------------------------

    // Fetch hospital staff
    fetchHospitalStaff: async function (hospitalId) {
      if (window.isSandboxMode) {
        return [];
      } else {
        const data = await withRetry(() => supabaseClient
          .from('hospital_staff')
          .select('*')
          .eq('hospital_id', hospitalId));
        return data;
      }
    },

    // Fetch emergency queue
    fetchEmergencyQueue: async function (hospitalId) {
      if (window.isSandboxMode) {
        return [];
      } else {
        const data = await withRetry(() => supabaseClient
          .from('emergency_queue')
          .select('*, bookings(*)')
          .eq('hospital_id', hospitalId)
          .order('queue_position', { ascending: true }));
        return data;
      }
    },

    // Update Hospital Beds
    updateHospitalBeds: async function (hospitalId, available_beds, icu_beds_available, capacity_status) {
      if (window.isSandboxMode) return null;
      const { data, error } = await supabaseClient
        .from('hospitals')
        .update({ available_beds, icu_beds_available, capacity_status })
        .eq('id', hospitalId)
        .select()
        .single();
      if (error) throw error;
      return data;
    },

    // Fetch analytics
    fetchHospitalAnalytics: async function (hospitalId) {
      if (window.isSandboxMode) return [];
      const data = await withRetry(() => supabaseClient
        .from('hospital_analytics')
        .select('*')
        .eq('hospital_id', hospitalId)
        .order('report_date', { ascending: false }));
      return data;
    },

    // Send Chat message
    sendChatMessage: async function (bookingId, senderUser, messageText) {
      if (window.isSandboxMode) return null;
      const { data, error } = await supabaseClient
        .from('chat_messages')
        .insert([{
          booking_id: bookingId,
          sender_id: senderUser.id,
          sender_name: senderUser.full_name || senderUser.name,
          sender_role: senderUser.role,
          message: messageText
        }])
        .select()
        .single();
      if (error) throw error;
      return data;
    },

    // Fetch Chat messages
    fetchChatMessages: async function (bookingId) {
      if (window.isSandboxMode) return [];
      const data = await withRetry(() => supabaseClient
        .from('chat_messages')
        .select('*')
        .eq('booking_id', bookingId)
        .order('created_at', { ascending: true }));
      return data;
    },

    // Accept Emergency Dispatch (Driver Console)
    acceptBooking: async function (bookingId, driverUser) {
      if (window.isSandboxMode) {
        const booking = localMockDB.bookings.find(b => b.id === bookingId);
        if (booking) {
          booking.status = 'accepted';
          booking.driver_id = driverUser.id;
          booking.driver_name = driverUser.name;
          booking.driver_vehicle = driverUser.vehicle_number;
          booking.driver_lat = driverUser.lat || 40.7484;
          booking.driver_lng = driverUser.lng || -73.9857;
          booking.eta = 4;

          this.triggerRealtimeUpdate('booking', booking);
        }
        return booking;
      } else {
        const { data, error } = await supabaseClient
          .from('bookings')
          .update({
            status: 'accepted',
            driver_id: driverUser.id,
            driver_name: driverUser.name,
            driver_vehicle: driverUser.vehicle_number,
            driver_lat: driverUser.lat || 40.7484,
            driver_lng: driverUser.lng || -73.9857,
            eta: 4
          })
          .eq('id', bookingId)
          .select()
          .single();
        if (error) throw error;
        return data;
      }
    },

    // Advance Booking status
    updateBookingStatus: async function (bookingId, newStatus) {
      if (window.isSandboxMode) {
        const booking = localMockDB.bookings.find(b => b.id === bookingId);
        if (booking) {
          booking.status = newStatus;
          if (newStatus === 'arrived') {
            booking.eta = 0;
          } else if (newStatus === 'enroute') {
            booking.eta = 3;
          } else if (newStatus === 'completed') {
            booking.eta = 0;
            // Sandbox decrement bed count
            if (booking.hospital_id) {
              const hosp = localMockDB.hospitals.find(h => h.id === booking.hospital_id);
              if (hosp) hosp.available_beds = Math.max(0, hosp.available_beds - 1);
            }
          }
          saveSandboxDB();
          this.triggerRealtimeUpdate('booking', booking);
        }
        return booking;
      } else {
        // If completed in live production, decrement beds count
        if (newStatus === 'completed') {
          const { data: bk } = await supabaseClient.from('bookings').select('hospital_id').eq('id', bookingId).single();
          if (bk && bk.hospital_id) {
            const { data: hosp } = await supabaseClient.from('hospitals').select('available_beds').eq('id', bk.hospital_id).single();
            if (hosp) {
              await supabaseClient.from('hospitals').update({ available_beds: Math.max(0, hosp.available_beds - 1) }).eq('id', bk.hospital_id);
            }
          }
        }

        const { data, error } = await supabaseClient
          .from('bookings')
          .update({ status: newStatus, eta: newStatus === 'arrived' ? 0 : newStatus === 'enroute' ? 3 : 0 })
          .eq('id', bookingId)
          .select()
          .single();
        if (error) throw error;
        return data;
      }
    },

    // Stream GPS moving coordinate updates
    updateLocation: async function (bookingId, driverId, lat, lng) {
      if (window.isSandboxMode) {
        const booking = localMockDB.bookings.find(b => b.id === bookingId);
        if (booking) {
          booking.driver_lat = lat;
          booking.driver_lng = lng;
          // Slowly decrease ETA based on coordinates close proximity
          this.triggerRealtimeUpdate('booking', booking);
          this.triggerRealtimeBroadcast('location-update', { bookingId, driverId, lat, lng });
        }
        return booking;
      } else {
        const { data, error } = await supabaseClient
          .from('bookings')
          .update({ driver_lat: lat, driver_lng: lng })
          .eq('id', bookingId)
          .select()
          .single();

        if (error) throw error;

        // Broadcast coordinates to listening Supabase Channels
        this.triggerRealtimeBroadcast('location-update', { bookingId, driverId, lat, lng });
        return data;
      }
    },

    // Send chat bubbles messages
    sendMessage: async function (bookingId, sender, text) {
      const message = {
        id: `msg_${Math.random().toString(36).substr(2, 9)}`,
        bookingId,
        sender,
        text,
        timestamp: new Date().toISOString()
      };
      
      this.triggerRealtimeBroadcast('chat-message', message);
      return message;
    },

    // Real-Time Event triggers listeners
    subscribeToChanges: function (onDatabaseChange) {
      if (window.isSandboxMode) {
        // Local events registry
        window.addEventListener('sandbox-db-update', (e) => {
          onDatabaseChange(e.detail);
        });
      } else if (supabaseClient) {
        // Postgres Realtime listener
        supabaseClient
          .channel('schema-db-changes')
          .on('postgres_changes', { event: '*', schema: 'public', table: 'bookings' }, payload => {
            onDatabaseChange({ type: 'booking', data: payload.new });
          })
          .on('postgres_changes', { event: '*', schema: 'public', table: 'hospitals' }, payload => {
            onDatabaseChange({ type: 'hospital', data: payload.new });
          })
          .subscribe();
      }
    },

    subscribeToBroadcasts: function (channelName, eventName, onMessage) {
      if (window.isSandboxMode) {
        window.addEventListener(`sandbox-broadcast-${channelName}-${eventName}`, (e) => {
          onMessage(e.detail);
        });
      } else if (supabaseClient) {
        supabaseClient
          .channel(channelName)
          .on('broadcast', { event: eventName }, payload => {
            onMessage(payload.payload);
          })
          .subscribe();
      }
    },

    // Internal Broadcast Helpers
    triggerRealtimeUpdate: function (type, data) {
      const event = new CustomEvent('sandbox-db-update', { detail: { type, data } });
      window.dispatchEvent(event);
    },

    triggerRealtimeBroadcast: function (eventName, payload) {
      if (window.isSandboxMode) {
        const event = new CustomEvent(`sandbox-broadcast-telemetry-${eventName}`, { detail: payload });
        window.dispatchEvent(event);
      } else if (supabaseClient) {
        supabaseClient
          .channel('telemetry')
          .send({
            type: 'broadcast',
            event: eventName,
            payload: payload
          });
      }
    }
  };
})();
