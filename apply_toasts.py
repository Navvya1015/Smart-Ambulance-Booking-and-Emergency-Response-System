import os
import re

app_js_path = 'js/app.js'
with open(app_js_path, 'r', encoding='utf-8') as f:
    content = f.read()

toast_logic = """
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
"""

content = content.replace('let chatMessagesLog = [];', 'let chatMessagesLog = [];\n' + toast_logic)

content = content.replace('alert(`SOS Dispatch Error: ${err.message}`);', 'window.showToast("Dispatch Error", err.message, "error");')

index_html_path = 'index.html'
with open(index_html_path, 'r', encoding='utf-8') as f:
    index_content = f.read()

index_content = index_content.replace("alert('Technical support ticket dispatched!')", "window.showToast('Ticket Sent', 'Technical support ticket dispatched!', 'success')")
index_content = index_content.replace("alert('Simulating direct emergency dial to: 911')", "window.showToast('Dialing', 'Simulating direct emergency dial to: 911', 'warning')")
index_content = index_content.replace("alert('Simulating direct regional dial to: +1 (555) 019-9911')", "window.showToast('Dialing', 'Simulating direct regional dial to: +1 (555) 019-9911', 'warning')")

content = content.replace('errorBox.innerText = `⚠️ ${err.message}`;\n        errorBox.style.display = \'block\';', 'window.showToast("Login Error", err.message, "error");')

with open(app_js_path, 'w', encoding='utf-8') as f:
    f.write(content)

with open(index_html_path, 'w', encoding='utf-8') as f:
    f.write(index_content)
