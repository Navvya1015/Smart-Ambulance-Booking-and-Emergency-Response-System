with open('js/app.js', 'r', encoding='utf-8') as f:
    lines = f.readlines()

# Python list is 0-indexed. Lines 2221 to 2690 correspond to index 2220 to 2689.
# We will keep lines[:2220] and lines[2690:]
new_lines = lines[:2220] + lines[2690:]

with open('js/app.js', 'w', encoding='utf-8') as f:
    f.writelines(new_lines)
