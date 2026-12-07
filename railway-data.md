# Structured data only available for 2017

https://data.gov.in/resource/indian-railways-time-table-trains-available-reservation-01112017

# TAG latest data

Behind paywall. Paywall doesn't protect link. Data as jpg images. No structured data.

On old SSL version causing errors

```
(Caused by SSLError(SSLError(1, '[SSL: UNSAFE_LEGACY_RENEGOTIATION_DISABLED] unsafe legacy renegotiation disabled (_ssl.c:997)')))
```

use unsafe ssl config to connect - https://stackoverflow.com/questions/71603314/ssl-error-unsafe-legacy-renegotiation-disabled

funny shivaji terminus has two codes CSTM and CSMT because of a name change

For railway stations with coordinates -
https://github.com/ashutiwari4/Indian-Railway-stations-location

Preview map providers -
https://leaflet-extras.github.io/leaflet-providers/preview/
Pioneer and watercolor are pretty cool

16M	train_details_2017.csv
156K	railway_station_coordinates.csv
35M	railway.db
7.2M	train_schedule.db (without coords)
3.2M	train_schedule.db.gz
7.7M	train_schedule.db (with coords)


Map bounds
NE: 35.6573 112.17041
SW: 7.99396 49.94385

# Railway data should be publicly accessible

I believe railway as a public service is essential to affordable, convenient and accessible mass transit in most countries, and especially so in a large country like India.

I also believe that for a public service like the railways a certain base level of data should be publicly accessible. Of course, value added services can exist on top of it. But a base level of static information, like routes, stations, coordinates, train services, approx fares can be made available in a structured format.

Interestingly, this data is available for 2017 as an excel sheet downloadable from [data.gov.in](https://data.gov.in/resource/indian-railways-time-table-trains-available-reservation-01112017). It has a bunch of useful information -

```
Train No,Train Name,SEQ,Station Code,Station Name,Arrival time,Departure Time,Distance,Source Station,Source Station Name,Destination Station,Destination Station Name
```

I'm sure that much has changed since 2017 but a more recent dataset is not available. Curiously, the railway [releases](https://www.irctctourism.com/gallery/tag.html) the official timetable called Trains At a Glance (TAG) in a book format. The problem is that it is entirely unstructured, not even a PDF but a bunch of pixelated images. So they have the data but are releasing it in a suboptimal format. Here, sample some screenshots from the book (I purchased it btw!).

TODO: Add a couple of images

I believe we can do better!

# Call for help

This is more of a call for help. To help parse the unstructured data in the images into a data format that is easy to lookup and query. I believe an excel sheet should be a good enough fit for this.

This is a possible bare-minimum table structure for the data is given below. This structure is derived from the data given in the 2017 excel sheet. More details can be added to it from other possibly live data sources for convenience. For e.g. -

* Latitude and Longitude of stations
* Train fare by distance/station
* Train on-time/delay tendency

```
Train
train_no, train_name, source_station, destination_station, tiers

Station
station_code, station_name

Train Schedule
train_no, seq, station_code, arrival_time, departure_time, distance
```

# A different way to travel

My exploration in railway schedules is driven by the idea of particular style of traveling and exploring. One where the idea is not reach "some" destination as quickly as possible but to reach "a" place. Making the travel part of the journey itself.

More specifically, I want to find all the places I can reach from Kolkata, my hometown, within a one night train journey. I can pick any one of those cities and reach their by morning well rested from a Sleeper/3AC train journey. Explore the town/city and go somewhere else from there the next night.

It sounds as it should. A bit whimsical and fantastic. But I think it's a great way to travel. I believe there will be others who might enjoy such a concept too. To make this possible, I'm making a website that can perform such queries on the railway timetable and show me places I can travel to on a map.

## Side note

The TAG railway data website is not well designed and its paywall is actually ineffective because the images are hosted on a public URL.

Here's how you can download the images for yourself. The below steps work on Ubuntu machine. You might have to tweak it to work on a different OS.

https://pastebin.com/DRf4430j

1. Save the following code in a filed called `scrape.py`.

```python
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
```

2. The website uses an older version of tls, so you have to configure your tls settings to adjust to it. Put the following settings in a file called `openssl.cnf`

```
openssl_conf = openssl_init

[openssl_init]
ssl_conf = ssl_sect

[ssl_sect]
system_default = system_default_sect

[system_default_sect]
Options = UnsafeLegacyRenegotiation
```

3. Run the command `OPENSSL_CONF=./openssl.cnf python scrape.py` to download the images. 
