"""Download the licensed editorial photographs and webfonts for offline use."""
from pathlib import Path
from urllib.request import urlopen
from concurrent.futures import ThreadPoolExecutor
from io import BytesIO
from PIL import Image

root = Path(__file__).resolve().parents[1] / 'assets'
photos = {'retreat': '1520250497591-112f2f40a3f4',
          'pavilion': '1566073771259-6a8506099945',
          'ocean': '1540541338287-41700207dee6'}


def photo(entry):
    name, source = entry
    url = f'https://images.unsplash.com/photo-{source}?w=2400&q=87&fit=max&fm=jpg'
    with urlopen(url, timeout=40) as response:
        image = Image.open(BytesIO(response.read())).convert('RGB')
    image.save(root / 'images' / (name + '.jpg'), quality=88, optimize=True, progressive=True)
    print(name, image.size)


def font(family):
    dest = root / 'fonts'
    dest.mkdir(exist_ok=True)
    base = 'https://cdn.jsdelivr.net/npm/@fontsource-variable/' + family + '@5/'
    for src, filename in [('LICENSE', family+'-LICENSE.txt'),
                          ('files/'+family+'-latin-wght-normal.woff2', family+'.woff2')]:
        data = urlopen(base+src, timeout=40).read()
        if filename.endswith('.woff2') and not data.startswith(b'wOF2'):
            raise ValueError(filename)
        (dest / filename).write_bytes(data)
        print(filename, len(data))


if __name__ == '__main__':
    with ThreadPoolExecutor(5) as pool:
        tasks = [pool.submit(photo, item) for item in photos.items()]
        tasks += [pool.submit(font, family) for family in ['cormorant-garamond','montserrat']]
        for task in tasks:
            task.result()
