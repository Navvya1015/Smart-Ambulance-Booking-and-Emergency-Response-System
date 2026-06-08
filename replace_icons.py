import os
import re

mapping = {
    'shield-alert': 'fa-solid fa-triangle-exclamation',
    'sparkles': 'fa-solid fa-wand-magic-sparkles',
    'layout-grid': 'fa-solid fa-grip',
    'log-out': 'fa-solid fa-right-from-bracket',
    'heart': 'fa-solid fa-heart',
    'truck': 'fa-solid fa-truck-medical',
    'landmark': 'fa-solid fa-hospital',
    'clock': 'fa-solid fa-clock',
    'layout-dashboard': 'fa-solid fa-table-columns',
    'log-in': 'fa-solid fa-right-to-bracket',
    'phone': 'fa-solid fa-phone',
    'message-square': 'fa-solid fa-message',
    'settings': 'fa-solid fa-gear',
    'x': 'fa-solid fa-xmark',
    'user-plus': 'fa-solid fa-user-plus',
    'heart-off': 'fa-solid fa-heart-crack',
    'activity': 'fa-solid fa-heart-pulse',
    'send': 'fa-solid fa-paper-plane',
    'play': 'fa-solid fa-play',
    'check-circle': 'fa-solid fa-circle-check',
    'list-collapse': 'fa-solid fa-list',
    'list': 'fa-solid fa-list'
}

def replace_lucide(content):
    def repl(m):
        icon = m.group(1)
        cls = mapping.get(icon, 'fa-solid fa-circle')
        rest = m.group(2)
        if 'class="' in rest:
            new_rest = rest.replace('class="', 'class="' + cls + ' ')
            return f'<i {new_rest}></i>'
        elif "class='" in rest:
            new_rest = rest.replace("class='", "class='" + cls + " ")
            return f'<i {new_rest}></i>'
        else:
            return f'<i class="{cls}" {rest}></i>'
            
    # Matches <i data-lucide="icon" ...></i>
    content = re.sub(r'<i\s+data-lucide="([^"]+)"([^>]*)></i>', repl, content)
    return content

for file in ['index.html', 'js/app.js', 'js/simulation.js']:
    path = os.path.join('.', file)
    if os.path.exists(path):
        with open(path, 'r', encoding='utf-8') as f:
            content = f.read()
        
        # Remove lucide.createIcons()
        content = re.sub(r'lucide\.createIcons\(\);?', '', content)
        # Remove Lucide CDN from index.html
        content = re.sub(r'<script src="https://unpkg\.com/lucide@latest"></script>', 
                         '<link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.5.1/css/all.min.css">', content)
        
        content = replace_lucide(content)
        
        with open(path, 'w', encoding='utf-8') as f:
            f.write(content)
        print(f'Processed {file}')
