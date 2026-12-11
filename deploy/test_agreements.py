"""Regression checks for consent, directory visibility, votes and retention."""
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import server


class AgreementsTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        config = patch.object(server,"DB",str(Path(tmp.name)/"test.sqlite"))
        config.start()
        self.addCleanup(config.stop)
        server.setup()
        self.db = server.connect()
        self.addCleanup(self.db.close)
        self.room = dict(wing="A",num=305,side="a",capacity=2)

    def call(self, uid, route, **data):
        with self.db:
            return server.api(self.db,route,data,{"id":uid,"first_name":"Test"})

    def test_registration_privacy_and_agreement_lifecycle(self):
        for uid in (1,2):
            with self.assertRaises(server.Problem):
                self.call(uid,"join",**self.room)
            self.call(uid,"join",consent=server.POLICY_VERSION,**self.room)
        with self.db:
            self.db.execute("UPDATE resident_privacy SET consent_version=NULL,consent_at=NULL WHERE id=2")
            self.db.execute("DROP VIEW directory_people")
            self.db.execute("CREATE VIEW directory_people AS SELECT p.* FROM people p JOIN "
                            "resident_privacy r USING(id) WHERE r.consent_version IS NOT NULL")
        server.setup()
        self.assertEqual(self.call(2,"state")["me"]["num"],305)
        self.assertEqual(len(self.call(1,"state")["neighbors"]),1)
        self.assertEqual(len(self.call(1,"residents",**self.room)["people"]),2)
        self.call(2,"join",**self.room)
        self.assertEqual(tuple(self.db.execute("SELECT consent_version,consent_at FROM resident_privacy "
                                               "WHERE id=2").fetchone()),(None,None))
        query = dict(scope="room",address=["A",305,"a"])
        self.assertEqual(self.call(1,"state")["agreementCount"]["room"],0)
        row = self.call(1,"agreements",**query,action="propose",topic=3,choices=[3,0])["items"][3]
        self.assertEqual(self.call(2,"state")["agreementPending"]["room"],1)
        self.call(2,"agreements",**query,action="confirm",topic=3,revision=row["revision"])
        self.assertEqual(self.call(2,"state")["agreementPending"]["room"],0)
        self.call(2,"remove-profile")
        self.assertIsNone(self.call(2,"state")["me"])
        with self.assertRaises(server.Problem):
            self.call(2,"join",**self.room)
        self.assertEqual(self.call(1,"agreements",**query)["items"][3]["count"],0)
        with self.db:
            self.db.execute("UPDATE resident_privacy SET last_open=10 WHERE id=1")
            server.expire_profiles(self.db,10+180*86400)
        for table in ("agreements","people","resident_privacy"):
            self.assertEqual(self.db.execute("SELECT COUNT(*) FROM "+table).fetchone()[0],0)


if __name__=="__main__":
    unittest.main()
