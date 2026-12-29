"""Run the whole pipeline: python pipeline/run.py, or REGION=shimla python pipeline/run.py for another place in regions/.

Places that meet are built one after the other. Once their roads are done, run joins.py level so their ends match, then the later steps; joins.py
itself comes last, after every place, and has to run again whenever one of them was rebuilt.
"""
import sys
import fetch, route, streets, highway, terrain, signs, satellite, detail, features, bazaar, town, lakes, fun, views, draw, check, check_town

for step in (fetch, route, streets, highway, terrain, signs, satellite, detail, features, bazaar, town, lakes, fun, views, draw):
    step.main()
good = [check.main(), check_town.main()]
sys.exit(0 if all(good) else 1)
