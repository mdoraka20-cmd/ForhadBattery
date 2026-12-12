import os
import shutil
import zipfile

def create_cpanel_deploy_zip():
    base_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    dist_dir = os.path.join(base_dir, 'dist')
    
    if not os.path.exists(dist_dir):
        print('dist directory does not exist, skipping zip creation.')
        return

    public_dir = os.path.join(base_dir, 'public')
    os.makedirs(public_dir, exist_ok=True)

    zip_filename = 'forhadbattery_cpanel_deploy.zip'
    temp_zip = os.path.join(base_dir, zip_filename)

    with zipfile.ZipFile(temp_zip, 'w', zipfile.ZIP_DEFLATED) as z:
        for root, dirs, files in os.walk(dist_dir):
            # Skip user attachments uploaded inside public/assets/aistudio
            if 'aistudio' in root:
                continue
            for file in files:
                if file.endswith('.zip'):
                    continue
                full_path = os.path.join(root, file)
                rel_path = os.path.relpath(full_path, dist_dir)
                z.write(full_path, arcname=rel_path)

    targets = [
        os.path.join(dist_dir, zip_filename),
        os.path.join(public_dir, zip_filename),
        os.path.join(dist_dir, 'voltgrid_cpanel_deploy.zip'),
        os.path.join(public_dir, 'voltgrid_cpanel_deploy.zip'),
    ]

    for target in targets:
        shutil.copyfile(temp_zip, target)

    print(f'[OK] {zip_filename} packaged successfully with direct root files.')

if __name__ == '__main__':
    create_cpanel_deploy_zip()
