with open('d:/Pj/AI-MULTILINGUAL-SUPPORT-main/frontend/src/App.jsx', 'r', encoding='utf-8') as f:
    for idx, line in enumerate(f, 1):
        if 'Localization Queue' in line or 'jobs.map' in line or 'FAILED' in line or 'progress' in line:
            if any(k in line for k in ['Queue', 'failed', 'job', 'Progress']):
                print(f"{idx}: {line.strip()}")
