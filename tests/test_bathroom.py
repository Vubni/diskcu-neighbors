import tempfile
import unittest
from contextlib import closing
from pathlib import Path
from unittest.mock import patch

import server


class BathroomTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        database = patch.object(server, "DB", str(Path(tmp.name)/"rooms.sqlite"))
        database.start()
        self.addCleanup(database.stop)
        server.setup()
        self.join(1,305,"a")
        self.join(2,305,"b")
        self.join(3,306,"b")

    def api(self, uid, route, **data):
        with closing(server.connect()) as db, db:
            return server.api(db,route,data,dict(id=uid,first_name=f"Жилец {uid}"))

    def join(self, uid, num, side):
        self.api(uid,"join",wing="A",num=num,side=side,capacity=3,consent=server.POLICY_VERSION)

    def bathroom(self, uid, **data):
        data.setdefault("address",["A",306 if uid==3 else 305,"a" if uid==1 else "b"])
        return self.api(uid,"bathroom",**data)

    def test_only_neighbors_see_marks_and_each_resident_sets_their_own(self):
        self.bathroom(1,action="routine",routine="both")
        self.assertEqual(self.bathroom(2)["routines"],[dict(name="Жилец 1",mine=False,routine="both")])
        self.assertEqual(self.bathroom(3)["routines"],[])
        with self.assertRaises(server.Problem):
            self.bathroom(3,address=["A",305,"a"])
        with self.assertRaises(server.Problem):
            self.bathroom(1,action="routine",routine="08:30")
        self.assertEqual(self.bathroom(1,action="routine",routine="")["routines"],[])
        self.assertEqual(self.api(1,"state")["agreementCount"],dict(room=0,block=0))

    def test_marks_follow_block_membership_and_disappear_on_removal(self):
        self.bathroom(1,action="routine",routine="morning")
        self.join(1,305,"b")
        self.assertEqual(self.bathroom(2)["routines"][0]["routine"],"morning")
        self.join(1,306,"b")
        for uid in (2,3):
            self.assertEqual(self.bathroom(uid)["routines"],[])
        self.bathroom(2,action="routine",routine="evening")
        self.api(2,"remove-profile")
        with closing(server.connect()) as db:
            self.assertFalse(db.execute("SELECT 1 FROM bath_routines").fetchone())

    def test_single_room_keeps_its_confirmed_rule_while_changes_are_pending(self):
        for uid in (1,2):
            self.join(uid,303,"a")
        query=dict(address=["A",303,"a"],scope="room",format=2,topic=4)
        rule=self.api(1,"agreements",**query,action="propose",choices=[1,0])["items"][4]
        self.api(2,"agreements",**query,action="confirm",revision=rule["revision"])
        self.api(1,"agreements",**query,action="propose",revision=rule["revision"],text="Решаем на месте")
        result=self.bathroom(2,address=query["address"],action="routine",routine="evening")
        self.assertEqual(result["rule"],dict(accepted=[1,0],pending=True))
