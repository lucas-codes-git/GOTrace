package gtfs

import "testing"

func TestParseGTFSClockAllowsPast24Hours(t *testing.T) {
	seconds, ok, err := parseGTFSClock("27:51:00")
	if err != nil || !ok {
		t.Fatalf("parseGTFSClock returned ok=%v err=%v", ok, err)
	}
	if want := uint32(27*3600 + 51*60); seconds != want {
		t.Fatalf("parseGTFSClock = %d, want %d", seconds, want)
	}
}

func TestParseGTFSClockReportsEmptyAsMissing(t *testing.T) {
	_, ok, err := parseGTFSClock("  ")
	if err != nil || ok {
		t.Fatalf("parseGTFSClock(empty) ok=%v err=%v, want ok=false err=nil", ok, err)
	}
}
