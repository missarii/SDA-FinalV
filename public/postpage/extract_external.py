#!/usr/bin/env python3
"""
Script to extract inline CSS and JavaScript from HTML files in postpage directory
and create external .css and .js files in the external/ subdirectory.
"""

import os
import re
from pathlib import Path

# Define the postpage directory
POSTPAGE_DIR = Path(__file__).parent
EXTERNAL_DIR = POSTPAGE_DIR / "external"

# Ensure external directory exists
EXTERNAL_DIR.mkdir(exist_ok=True)

# List of HTML files to process
html_files = [
    "accommodationpost.html",
    "assistivepost.html",
    "cleaningpost.html",
    "earlychildhoodpost.html",
    "employmentpost.html",
    "gardeningpost.html",
    "planpost.html",
    "socialpost.html",
    "supportpost.html",
    "therapypost.html",
    "transportpost.html"
]

def extract_and_replace(html_file):
    """Extract CSS and JS from HTML file and create external files."""
    
    html_path = POSTPAGE_DIR / html_file
    base_name = html_file.replace(".html", "")
    
    css_file = f"{base_name}_style.css"
    js_file = f"{base_name}_script.js"
    
    css_path = EXTERNAL_DIR / css_file
    js_path = EXTERNAL_DIR / js_file
    
    print(f"Processing {html_file}...")
    
    # Read the HTML file
    with open(html_path, 'r', encoding='utf-8') as f:
        content = f.read()
    
    # Extract CSS (between <style> and </style>)
    css_match = re.search(r'<style>(.*?)</style>', content, re.DOTALL)
    if css_match:
        css_content = css_match.group(1).strip()
        with open(css_path, 'w', encoding='utf-8') as f:
            f.write(css_content)
        print(f"  ✓ Created {css_file}")
        
        # Replace inline style with link to external CSS
        content = re.sub(
            r'<style>.*?</style>',
            f'<link rel="stylesheet" href="external/{css_file}">',
            content,
            flags=re.DOTALL
        )
    
    # Extract JavaScript (between <script> and </script>)
    js_match = re.search(r'<script>(.*?)</script>', content, re.DOTALL)
    if js_match:
        js_content = js_match.group(1).strip()
        with open(js_path, 'w', encoding='utf-8') as f:
            f.write(js_content)
        print(f"  ✓ Created {js_file}")
        
        # Replace inline script with external script tag
        content = re.sub(
            r'<script>.*?</script>',
            f'<script src="external/{js_file}"></script>',
            content,
            flags=re.DOTALL
        )
    
    # Write the updated HTML file
    with open(html_path, 'w', encoding='utf-8') as f:
        f.write(content)
    print(f"  ✓ Updated {html_file}\n")

# Process all HTML files
for html_file in html_files:
    html_path = POSTPAGE_DIR / html_file
    if html_path.exists():
        extract_and_replace(html_file)
    else:
        print(f"Warning: {html_file} not found, skipping...\n")

print("✅ All files processed successfully!")
