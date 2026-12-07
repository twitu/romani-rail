import requests
import os

url_base = "https://www.irctctourism.com/packageImage/TagBook/2023/English/files/page/"
folder = "image"

if not os.path.exists(folder):
    os.makedirs(folder)

for i in range(1, 482):
    url = f'{url_base}{i}.jpg'
    response = requests.get(url)

    if response.status_code == 200:
        with open(f'{folder}/image{i}.jpg', 'wb') as f:
            f.write(response.content)
    else:
        print(f'Failed to download image {i}')
